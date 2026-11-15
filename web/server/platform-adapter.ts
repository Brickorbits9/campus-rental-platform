import
{
    createHash,
    randomUUID
}
from 'node:crypto';
import
{
    createService,
    createMemoryRepository,
    createDemoSeed
}
from './platform.generated.js';

type RecordValue = Record<string, any>;
type DemoRole = 'guest' | 'pending' | 'borrower';
type Bindings =
{
    DB?: D1Database;
    BUCKET?: R2Bucket;
};
type Workspace =
{
    id: string;
    state: RecordValue;
    role: DemoRole;
    revision: number;
    cookie: string | null;
};

const cookieName = 'campus_rental_workspace';
const userIds =
{
    guest: null,
    pending: 'demoPending',
    borrower: 'demoBorrower'
};
const availableActions = new Set(['getSession', 'getCatalog', 'getItem', 'login', 'logout', 'submitVerification', 'saveItem', 'listMyItems', 'setItemStatus', 'quoteOrder', 'createOrder', 'listOrders', 'getOrder', 'acceptOrder', 'cancelOrder', 'requestExtension', 'respondExtension', 'getCredential', 'confirmInspection', 'listMessages', 'markMessageRead', 'createTicket', 'listTickets', 'getTicket', 'replyTicket', 'getRules', 'getCoupons', 'claimCoupon', 'updateProfile', 'requestDeletion', 'exportMyData', 'getAdminAccess', 'authorizeFiles']);
const uuidPattern = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const workspacePattern = new RegExp('^' + uuidPattern + '$', 'i');
const filePattern = new RegExp('^(public|private)/(demoBorrower|demoPending)/(item|verification|evidence)/(' + uuidPattern + ')\\.(jpg|png|webp|gif)$', 'i');
const maxUploadBytes = 10 * 1024 * 1024;

class ApiError extends Error
{
    code: string;
    status: number;
    constructor(code: string, message: string, status = 400)
    {
        super(message);
        this.code = code;
        this.status = status;
    }
}

function requireDatabase(bindings: Bindings)
{
    if (!bindings.DB) throw new ApiError('STORAGE_UNAVAILABLE', '资料存储暂不可用，请稍后重试。', 503);
    return bindings.DB;
}

function requireBucket(bindings: Bindings)
{
    if (!bindings.BUCKET) throw new ApiError('UPLOAD_UNAVAILABLE', '图片存储暂不可用，请稍后重试。', 503);
    return bindings.BUCKET;
}

function readCookie(request: Request)
{
    const entry = (request.headers.get('Cookie') || '').split(';').map(value => value.trim()).find(value => value.startsWith(cookieName + '='));
    const value = entry ? entry.slice(cookieName.length + 1) : '';
    return workspacePattern.test(value) ? value : '';
}

function buildCookie(request: Request, id: string)
{
    return cookieName + '=' + id + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000' + (new URL(request.url).protocol === 'https:' ? '; Secure' : '');
}

function jsonResponse(body: unknown, status = 200, workspace?: Workspace)
{
    const headers = new Headers(
    {
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
    });
    if (workspace?.cookie) headers.set('Set-Cookie', workspace.cookie);
    return Response.json(body,
    {
        status,
        headers
    });
}

function errorResponse(error: unknown, workspace?: Workspace)
{
    const value = error as
    {
        code?: string;
        message?: string;
        status?: number
    };
    const code = value.code || 'INTERNAL_ERROR';
    const status = value.status || (code === 'LOGIN_REQUIRED' ? 401 : /FORBIDDEN|VERIFICATION_REQUIRED|PHONE_VERIFICATION_REQUIRED|GUARDIAN_REQUIRED/.test(code) ? 403 : code === 'NOT_FOUND' ? 404 : code === 'UNKNOWN_ACTION' ? 400 : value.code ? 422 : 500);
    return jsonResponse(
    {
        error:
        {
            code,
            message: code === 'INTERNAL_ERROR' ? '服务暂时无法完成，请稍后重试。' : value.message || '请检查资料后重试。'
        }
    }, status, workspace);
}

function assertSameOrigin(request: Request)
{
    const origin = request.headers.get('Origin');
    if (origin && origin !== new URL(request.url).origin) throw new ApiError('FORBIDDEN_ORIGIN', '请从本站页面提交。', 403);
}

async function readBody(request: Request, limit: number)
{
    if (Number(request.headers.get('Content-Length') || 0) > limit) throw new ApiError('PAYLOAD_TOO_LARGE', '提交内容超过允许大小。', 413);
    const reader = request.body?.getReader();
    if (!reader) return new Uint8Array();
    const chunks: Uint8Array[] = [];
    let length = 0;
    while (true)
    {
        const
        {
            done,
            value
        } = await reader.read();
        if (done) break;
        length += value.byteLength;
        if (length > limit)
        {
            await reader.cancel();
            throw new ApiError('PAYLOAD_TOO_LARGE', '提交内容超过允许大小。', 413);
        }
        chunks.push(value);
    }
    const result = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks)
    {
        result.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return result;
}

async function readJson(request: Request)
{
    let data: unknown;
    try
    {
        const bytes = await readBody(request, 128000);
        data = JSON.parse(new TextDecoder().decode(bytes));
    }
    catch (error)
    {
        if (error instanceof ApiError) throw error;
        throw new ApiError('INVALID_JSON', '提交内容格式不正确。');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new ApiError('INVALID_INPUT', '请检查提交资料。');
    return data as RecordValue;
}

async function loadWorkspace(request: Request, bindings: Bindings, create = true): Promise<Workspace>
{
    const database = requireDatabase(bindings);
    const requestedId = readCookie(request);
    let id = requestedId || randomUUID();
    let row = requestedId ? await database.prepare('SELECT id, state, role, revision FROM rental_workspaces WHERE id = ?').bind(id).first<RecordValue>() : null;
    let created = false;
    if (!row && create)
    {
        if (requestedId) id = randomUUID();
        const state = createDemoSeed(Date.now());
        const now = Date.now();
        await database.prepare('INSERT OR IGNORE INTO rental_workspaces (id, state, role, revision, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)').bind(id, JSON.stringify(state), 'guest', now, now).run();
        row = await database.prepare('SELECT id, state, role, revision FROM rental_workspaces WHERE id = ?').bind(id).first<RecordValue>();
        created = true;
    }
    if (!row) throw new ApiError('LOGIN_REQUIRED', '请先登录。', 401);
    let state: RecordValue;
    try
    {
        state = JSON.parse(String(row.state));
    }
    catch
    {
        throw new ApiError('STORAGE_UNAVAILABLE', '资料暂时无法读取，请稍后重试。', 503);
    }
    return (
    {
        id: String(row.id),
        state,
        role: Object.hasOwn(userIds, row.role) ? row.role : 'guest',
        revision: Number(row.revision),
        cookie: created || !requestedId ? buildCookie(request, id) : null
    });
}

async function persistWorkspace(workspace: Workspace, state: RecordValue, role: DemoRole, bindings: Bindings)
{
    const database = requireDatabase(bindings);
    const result = await database.prepare('UPDATE rental_workspaces SET state = ?, role = ?, revision = revision + 1, updated_at = ? WHERE id = ? AND revision = ?').bind(JSON.stringify(state), role, Date.now(), workspace.id, workspace.revision).run();
    if (result.meta.changes !== 1) throw new ApiError('WORKSPACE_CONFLICT', '资料刚刚有更新，请刷新后重试本次操作。', 409);
    workspace.state = state;
    workspace.role = role;
    workspace.revision += 1;
}

function serviceFor(workspace: Workspace)
{
    const repository = createMemoryRepository(workspace.state);
    const service = createService(
    {
        repository,
        clock: Date.now,
        createId: (prefix: string) => prefix + '_' + randomUUID(),
        security:
        {
            hash: (value: unknown) => createHash('sha256').update(String(value)).digest('hex'),
            randomToken: () => randomUUID()
        },
        ownerAccess:
        {
            enabled: true,
            ownerPhoneNumber: '',
            appId: ''
        },
        capabilities:
        {
            paymentConfigured: false,
            identityConfigured: false,
            demoPayments: false
        }
    });
    return (
    {
        repository,
        service
    });
}

function contextFor(role: DemoRole)
{
    return (
    {
        demo: true,
        userId: userIds[role],
        verifiedPhone: role === 'guest' ? undefined : 'DEMO-PHONE',
        openid: 'web-demo-' + role
    });
}

function annotateUser(user: RecordValue | null, role: DemoRole)
{
    return user ?
    {
        ...user,
        demoRole: role,
        phoneMasked: '本地演示号码',
        simulatedIdentity: true
    } : null;
}

async function sessionData(workspace: Workspace)
{
    const
    {
        service
    } = serviceFor(workspace);
    const result = await service.call('getSession',
    {
    }, contextFor(workspace.role));
    return (
    {
        user: annotateUser(result.user, workspace.role),
        role: workspace.role,
        demo: true,
        capabilities: result.capabilities
    });
}

export async function handleSession(request: Request, bindings: Bindings)
{
    let workspace: Workspace | undefined;
    try
    {
        if (request.method !== 'GET') assertSameOrigin(request);
        const body = request.method === 'POST' ? await readJson(request) : null;
        if (body && !Object.hasOwn(userIds, body.role)) throw new ApiError('INVALID_ROLE', '请选择访客、待认证或普通求租浏览身份。');
        workspace = await loadWorkspace(request, bindings);
        if (body) await persistWorkspace(workspace, workspace.state, body.role, bindings);
        return jsonResponse(await sessionData(workspace), 200, workspace);
    }
    catch (error)
    {
        return errorResponse(error, workspace);
    }
}

function fileKey(fileId: string)
{
    if (typeof fileId !== 'string' || !fileId.startsWith('/api/files/')) throw new ApiError('FORBIDDEN_FILE', '请上传本账户的图片。', 403);
    const key = fileId.slice('/api/files/'.length);
    if (!filePattern.test(key)) throw new ApiError('FORBIDDEN_FILE', '图片引用不正确。', 403);
    return key;
}

async function validateUploadedFiles(action: string, payload: RecordValue, workspace: Workspace, bindings: Bindings)
{
    const groups: Array <
    {
        values: unknown;
        kind: string;
    } > = [];
    const input = payload.item && typeof payload.item === 'object' ? payload.item : payload;
    if (action === 'saveItem')
    {
        if (input.images !== undefined) groups.push(
        {
            values: input.images,
            kind: 'item'
        });
        if (input.coverImage) groups.push(
        {
            values: [input.coverImage],
            kind: 'item'
        });
    }
    if (action === 'submitVerification') groups.push(
    {
        values: payload.proofFiles || [],
        kind: 'verification'
    });
    if (action === 'createTicket' || action === 'replyTicket') groups.push(
    {
        values: payload.files || [],
        kind: 'evidence'
    });
    if (action === 'updateProfile' && payload.avatar) groups.push(
    {
        values: [payload.avatar],
        kind: 'item'
    });
    if (action === 'authorizeFiles') groups.push(
    {
        values: payload.files || [],
        kind: 'private'
    });
    for (const group of groups)
    {
        if (!Array.isArray(group.values) || group.values.length > 12) throw new ApiError('INVALID_FILES', '图片数量不正确。');
        for (const file of group.values)
        {
            const key = fileKey(file);
            const object = await requireBucket(bindings).head(key);
            const matchesKind = group.kind === 'private' ? ['verification', 'evidence'].includes(object?.customMetadata?.kind || '') : object?.customMetadata?.kind === group.kind;
            if (!object || object.customMetadata?.workspaceId !== workspace.id || object.customMetadata?.userId !== userIds[workspace.role] || !matchesKind) throw new ApiError('FORBIDDEN_FILE', '图片不属于当前浏览账户，请重新上传。', 403);
        }
    }
}

export async function handlePlatform(request: Request, bindings: Bindings)
{
    let workspace: Workspace | undefined;
    try
    {
        assertSameOrigin(request);
        const body = await readJson(request);
        const action = body.action;
        if (typeof action !== 'string' || !availableActions.has(action)) throw new ApiError('FORBIDDEN_ACTION', '本地浏览暂未开放这项操作。', 403);
        const payload = body.payload === undefined ?
        {
        } : body.payload;
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new ApiError('INVALID_INPUT', '提交资料格式不正确。');
        workspace = await loadWorkspace(request, bindings);
        const role = action === 'logout' ? 'guest' : action === 'login' && workspace.role === 'guest' ? 'pending' : workspace.role;
        if (action === 'logout')
        {
            await persistWorkspace(workspace, workspace.state, role, bindings);
            return jsonResponse(await sessionData(workspace), 200, workspace);
        }
        await validateUploadedFiles(action, payload,
        {
            ...workspace,
            role
        }, bindings);
        const
        {
            repository,
            service
        } = serviceFor(workspace);
        const result = await service.call(action, payload, contextFor(role));
        const state = repository.snapshot();
        if (role !== workspace.role || JSON.stringify(state) !== JSON.stringify(workspace.state)) await persistWorkspace(workspace, state, role, bindings);
        if (result.user) result.user = annotateUser(result.user, role);
        if (action === 'getSession') Object.assign(result,
        {
            role,
            demo: true
        });
        return jsonResponse(result, 200, workspace);
    }
    catch (error)
    {
        return errorResponse(error, workspace);
    }
}

function imageNumber(bytes: Uint8Array, offset: number, size: 2 | 4, littleEndian = false)
{
    const view = new DataView(bytes.buffer, bytes.byteOffset + offset, size);
    return size === 2 ? view.getUint16(0, littleEndian) : view.getUint32(0, littleEndian);
}

function imageText(bytes: Uint8Array, start: number, end: number)
{
    return String.fromCharCode(...bytes.subarray(start, end));
}

function validPng(bytes: Uint8Array)
{
    if (bytes.length < 45 || ![137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)) return false;
    let offset = 8;
    let header = false;
    let imageBytes = 0;
    while (offset + 12 <= bytes.length)
    {
        const length = imageNumber(bytes, offset, 4);
        const type = imageText(bytes, offset + 4, offset + 8);
        const data = offset + 8;
        const end = data + length + 4;
        if (end > bytes.length || !/^[A-Za-z]{4}$/.test(type)) return false;
        if (!header)
        {
            if (type !== 'IHDR' || length !== 13) return false;
            if (!imageNumber(bytes, data, 4) || !imageNumber(bytes, data + 4, 4)) return false;
            const depths = bytes[data + 9] === 0 ? [1, 2, 4, 8, 16] : bytes[data + 9] === 3 ? [1, 2, 4, 8] : [2, 4, 6].includes(bytes[data + 9]) ? [8, 16] : [];
            if (!depths.includes(bytes[data + 8]) || bytes[data + 10] !== 0 || bytes[data + 11] !== 0 || bytes[data + 12] > 1) return false;
            header = true;
        }
        else if (type === 'IHDR') return false;
        if (type === 'IDAT') imageBytes += length;
        if (type === 'IEND') return length === 0 && imageBytes > 0;
        offset = end;
    }
    return false;
}

function validJpeg(bytes: Uint8Array)
{
    if (bytes.length < 4 || bytes[0] !== 255 || bytes[1] !== 216) return false;
    let offset = 2;
    let frame = false;
    let height = 0;
    let scan = false;
    while (offset < bytes.length)
    {
        if (bytes[offset] !== 255) return false;
        while (offset < bytes.length && bytes[offset] === 255) offset += 1;
        if (offset >= bytes.length) return false;
        const marker = bytes[offset++];
        if (marker === 217) return frame && height > 0 && scan;
        if (marker === 216 || marker === 0 || marker >= 208 && marker <= 215) return false;
        if (marker === 1) continue;
        if (offset + 2 > bytes.length) return false;
        const length = imageNumber(bytes, offset, 2);
        const data = offset + 2;
        const end = offset + length;
        if (length < 2 || end > bytes.length) return false;
        if (marker >= 192 && marker <= 207 && ![196, 200, 204].includes(marker))
        {
            if (length < 8 || !bytes[data] || bytes[data] > 16 || !bytes[data + 5] || length < 8 + bytes[data + 5] * 3 || !imageNumber(bytes, data + 3, 2)) return false;
            frame = true;
            height = imageNumber(bytes, data + 1, 2);
        }
        if (marker === 220)
        {
            if (length !== 4) return false;
            height = imageNumber(bytes, data, 2);
        }
        offset = end;
        if (marker !== 218) continue;
        if (!frame || length < 6 || !bytes[data] || length < 6 + bytes[data] * 2) return false;
        scan = true;
        let entropy = false;
        while (offset < bytes.length)
        {
            if (bytes[offset] !== 255)
            {
                entropy = true;
                offset += 1;
                continue;
            }
            const start = offset;
            while (offset < bytes.length && bytes[offset] === 255) offset += 1;
            if (offset >= bytes.length) return false;
            const next = bytes[offset];
            if (next === 0 || next === 1 || next >= 208 && next <= 215)
            {
                if (next === 0) entropy = true;
                offset += 1;
                continue;
            }
            if (next === 220)
            {
                const lineOffset = offset + 1;
                if (lineOffset + 4 > bytes.length || imageNumber(bytes, lineOffset, 2) !== 4) return false;
                height = imageNumber(bytes, lineOffset + 2, 2);
                offset = lineOffset + 4;
                continue;
            }
            offset = start;
            break;
        }
        if (!entropy) return false;
    }
    return false;
}

function validWebpFrame(bytes: Uint8Array, type: string, start: number, length: number)
{
    if (type === 'VP8 ')
    {
        return length > 10 && !(bytes[start] & 1) && bytes[start + 3] === 157 && bytes[start + 4] === 1 && bytes[start + 5] === 42 && (imageNumber(bytes, start + 6, 2, true) & 16383) > 0 && (imageNumber(bytes, start + 8, 2, true) & 16383) > 0;
    }
    return type === 'VP8L' && length > 5 && bytes[start] === 47 && imageNumber(bytes, start + 1, 4, true) >>> 29 === 0;
}

function validWebpChunks(bytes: Uint8Array, start: number, end: number, animation: boolean)
{
    let offset = start;
    let image = false;
    let frames = false;
    let extended = false;
    let timing = false;
    while (offset + 8 <= end)
    {
        const type = imageText(bytes, offset, offset + 4);
        const length = imageNumber(bytes, offset + 4, 4, true);
        const data = offset + 8;
        const next = data + length + length % 2;
        if (next > end) return false;
        if (type === 'VP8 ' || type === 'VP8L')
        {
            if (!validWebpFrame(bytes, type, data, length)) return false;
            image = true;
        }
        if (type === 'VP8X')
        {
            if (length !== 10) return false;
            extended = true;
        }
        if (type === 'ANIM')
        {
            if (length !== 6) return false;
            timing = true;
        }
        if (type === 'ANMF' && animation)
        {
            if (length < 16 || !validWebpChunks(bytes, data + 16, data + length, false)) return false;
            frames = true;
        }
        offset = next;
    }
    return offset === end && (image || animation && extended && timing && frames);
}

function validWebp(bytes: Uint8Array)
{
    if (bytes.length < 20 || imageText(bytes, 0, 4) !== 'RIFF' || imageText(bytes, 8, 12) !== 'WEBP') return false;
    const end = imageNumber(bytes, 4, 4, true) + 8;
    return end <= bytes.length && end >= 20 && validWebpChunks(bytes, 12, end, true);
}

function gifBlocks(bytes: Uint8Array, start: number)
{
    let offset = start;
    let size = 0;
    while (offset < bytes.length)
    {
        const length = bytes[offset++];
        if (!length) return (
        {
            end: offset,
            size
        });
        if (offset + length > bytes.length) return null;
        size += length;
        offset += length;
    }
    return null;
}

function validGif(bytes: Uint8Array)
{
    const signature = imageText(bytes, 0, 6);
    if (bytes.length < 14 || !['GIF87a', 'GIF89a'].includes(signature) || !imageNumber(bytes, 6, 2, true) || !imageNumber(bytes, 8, 2, true)) return false;
    let offset = 13 + (bytes[10] & 128 ? 3 * 2 ** ((bytes[10] & 7) + 1) : 0);
    let image = false;
    while (offset < bytes.length)
    {
        const marker = bytes[offset++];
        if (marker === 59) return image;
        if (marker === 33)
        {
            offset += 1;
            const blocks = gifBlocks(bytes, offset);
            if (!blocks) return false;
            offset = blocks.end;
        }
        else if (marker === 44)
        {
            if (offset + 9 > bytes.length || !imageNumber(bytes, offset + 4, 2, true) || !imageNumber(bytes, offset + 6, 2, true)) return false;
            const localColors = bytes[offset + 8];
            offset += 9 + (localColors & 128 ? 3 * 2 ** ((localColors & 7) + 1) : 0);
            if (offset >= bytes.length || bytes[offset] < 1 || bytes[offset] > 8) return false;
            const blocks = gifBlocks(bytes, offset + 1);
            if (!blocks || !blocks.size) return false;
            image = true;
            offset = blocks.end;
        }
        else return false;
    }
    return false;
}

function detectImage(bytes: Uint8Array)
{
    if (validPng(bytes)) return (
    {
        mime: 'image/png',
        extension: 'png'
    });
    if (validJpeg(bytes)) return (
    {
        mime: 'image/jpeg',
        extension: 'jpg'
    });
    if (validWebp(bytes)) return (
    {
        mime: 'image/webp',
        extension: 'webp'
    });
    if (validGif(bytes)) return (
    {
        mime: 'image/gif',
        extension: 'gif'
    });
    return null;
}

export async function handleUpload(request: Request, bindings: Bindings)
{
    let workspace: Workspace | undefined;
    try
    {
        assertSameOrigin(request);
        workspace = await loadWorkspace(request, bindings);
        const user = workspace.state.users?.[userIds[workspace.role] || ''];
        if (!user || user.disabled) throw new ApiError('LOGIN_REQUIRED', '请先登录后上传图片。', 401);
        const bytes = await readBody(request, maxUploadBytes + 65536);
        let form: FormData;
        try
        {
            form = await new Response(bytes,
            {
                headers:
                {
                    'Content-Type': request.headers.get('Content-Type') || ''
                }
            }).formData();
        }
        catch
        {
            throw new ApiError('INVALID_UPLOAD', '上传内容格式不正确，请重新选择图片。');
        }
        const file = form.get('file');
        const kind = form.get('kind') || 'item';
        if (!['item', 'verification', 'evidence'].includes(String(kind))) throw new ApiError('INVALID_UPLOAD_KIND', '请选择设备、认证材料或工单证据。');
        if (!(file instanceof File) || !file.size) throw new ApiError('INVALID_IMAGE', '请选择需要上传的图片。');
        if (file.size > maxUploadBytes) throw new ApiError('IMAGE_TOO_LARGE', '每张图片不能超过10MB。', 413);
        const content = new Uint8Array(await file.arrayBuffer());
        const image = detectImage(content);
        const claimedMime = file.type === 'image/jpg' ? 'image/jpeg' : file.type;
        if (!image || claimedMime !== image.mime) throw new ApiError('INVALID_IMAGE', '请上传有效的JPG、PNG、WebP或GIF图片。', 415);
        const folder = kind === 'item' ? 'public' : 'private';
        const key = folder + '/' + user.id + '/' + kind + '/' + randomUUID() + '.' + image.extension;
        await requireBucket(bindings).put(key, content,
        {
            httpMetadata:
            {
                contentType: image.mime
            },
            customMetadata:
            {
                workspaceId: workspace.id,
                userId: user.id,
                kind: String(kind)
            }
        });
        return jsonResponse(
        {
            fileId: '/api/files/' + key
        }, 201, workspace);
    }
    catch (error)
    {
        return errorResponse(error, workspace);
    }
}

export async function handleFile(request: Request, path: string[], bindings: Bindings)
{
    try
    {
        const key = path.join('/');
        if (!filePattern.test(key)) throw new ApiError('NOT_FOUND', '图片不存在。', 404);
        const parts = key.split('/');
        const privateFile = parts[0] === 'private';
        if (privateFile && (parts[2] === 'item' || !readCookie(request))) throw new ApiError('FORBIDDEN_FILE', '无权查看这份材料。', 403);
        if (!privateFile && parts[2] !== 'item') throw new ApiError('NOT_FOUND', '图片不存在。', 404);
        const workspace = privateFile ? await loadWorkspace(request, bindings, false) : null;
        if (workspace && (userIds[workspace.role] !== parts[1] || !workspace.state.users?.[parts[1]] || workspace.state.users[parts[1]].disabled)) throw new ApiError('FORBIDDEN_FILE', '无权查看这份材料。', 403);
        const object = await requireBucket(bindings).get(key);
        if (!object) throw new ApiError('NOT_FOUND', '图片不存在。', 404);
        if (workspace && (object.customMetadata?.workspaceId !== workspace.id || object.customMetadata?.userId !== userIds[workspace.role])) throw new ApiError('FORBIDDEN_FILE', '无权查看这份材料。', 403);
        const headers = new Headers(
        {
            'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream',
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': privateFile ? 'private, no-store' : 'public, max-age=86400',
            'Content-Security-Policy': "default-src 'none'"
        });
        return new Response(object.body,
        {
            headers
        });
    }
    catch (error)
    {
        return errorResponse(error);
    }
}
