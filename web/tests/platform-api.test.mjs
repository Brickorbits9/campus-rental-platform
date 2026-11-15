import test from "node:test";
import assert from "node:assert/strict";
import
{
    handleSession,
    handlePlatform,
    handleUpload,
    handleFile
}
from "../server/platform-adapter.ts";
const imageFixtures =
{
    "png": "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWNQSXDaDMIMMAYAMfgF5YwgxSgAAAAASUVORK5CYII=",
    "jpeg": "/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAACAAIDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAACBf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AAAJL//Z",
    "progressiveJpeg": "/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wgARCAACAAIDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABUBAQEAAAAAAAAAAAAAAAAAAAIE/9oADAMBAAIQAxAAAAEDJ//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAQUCf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Bf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Bf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEABj8Cf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAT8hf//aAAwDAQACAAMAAAAQC//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQMBAT8Qf//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQIBAT8Qf//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAT8Qf//Z",
    "webp": "UklGRlAAAABXRUJQVlA4WAoAAAAQAAAAAQAAAQAAQUxQSAUAAAAAs7OzswBWUDggJAAAAHABAJ0BKgIAAgABQCYlmAJ0AXUAAP7z3r/e/7j9o/3fg4AAAA==",
    "losslessWebp": "UklGRh4AAABXRUJQVlA4TBEAAAAvAUAAEAdQsJJUqLOBiOh/AAA=",
    "gif": "R0lGODlhAQABAIAAAExpcSRgQiH5BAUAAAAALAAAAAABAAEAAAICTAEAOw==",
    "animatedGif": "R0lGODlhAQABAIAAAExpcf8AACH/C05FVFNDQVBFMi4wAwEAAAAh+QQFCgAAACwAAAAAAQABAAACAkwBACH5BAUKAAAALAAAAAABAAEAgExpcQAA/wICTAEAOw==",
    "animatedWebp": "UklGRsIAAABXRUJQVlA4WAoAAAACAAAAAAAAAAAAQU5JTQYAAAD/////AABBTk1GSAAAAAAAAAAAAAAAAAAAAGQAAAJWUDggMAAAANABAJ0BKgEAAQABQCYloAJ0ugH4AAOwAP7y63/82BXNc+/3/9Lg/S4P0uD/0pAAAEFOTUZGAAAAAAAAAAAAAAAAAAAAZAAAAFZQOCAuAAAAlAEAnQEqAQABAAAAJiWgAnS6AAOYAP77VeP/pcH/0uD/6XB/6XB/G7LOG6QAAA=="
};

class MemoryDatabase
{
    rows = new Map();
    conflictOnce = false;
    prepare(sql)
    {
        const database = this;
        return (
        {
            bind(...args)
            {
                return (
                {
                    async first()
                    {
                        return structuredClone(database.rows.get(args[0]) || null);
                    },
                    async run()
                    {
                        if (sql.startsWith("INSERT"))
                        {
                            if (database.rows.has(args[0])) return (
                            {
                                meta:
                                {
                                    changes: 0
                                }
                            });
                            database.rows.set(args[0],
                            {
                                id: args[0],
                                state: args[1],
                                role: args[2],
                                revision: 0
                            });
                            return (
                            {
                                meta:
                                {
                                    changes: 1
                                }
                            });
                        }
                        if (database.conflictOnce)
                        {
                            database.conflictOnce = false;
                            return (
                            {
                                meta:
                                {
                                    changes: 0
                                }
                            });
                        }
                        const row = database.rows.get(args[3]);
                        if (!row || row.revision !== args[4]) return (
                        {
                            meta:
                            {
                                changes: 0
                            }
                        });
                        Object.assign(row,
                        {
                            state: args[0],
                            role: args[1],
                            revision: row.revision + 1
                        });
                        return (
                        {
                            meta:
                            {
                                changes: 1
                            }
                        });
                    }
                });
            }
        });
    }
}
class MemoryBucket
{
    objects = new Map();
    async put(key, body, options)
    {
        this.objects.set(key,
        {
            body,
            ...options
        });
    }
    async head(key)
    {
        return this.objects.get(key) || null;
    }
    async get(key)
    {
        return this.objects.get(key) || null;
    }
}

function fixture()
{
    const database = new MemoryDatabase();
    const bucket = new MemoryBucket();
    return (
    {
        database,
        bucket,
        bindings:
        {
            DB: database,
            BUCKET: bucket
        }
    });
}

function request(path, body, cookie = "")
{
    return new Request("https://campus.test" + path,
    {
        method: body === void 0 ? "GET" : "POST",
        headers:
        {
            Cookie: cookie,
            "Content-Type": "application/json"
        },
        body: body === void 0 ? void 0 : JSON.stringify(body)
    });
}
async function browser(bindings)
{
    const response = await handleSession(request("/api/session"), bindings);
    assert.equal(response.status, 200);
    return response.headers.get("Set-Cookie").split(";")[0];
}
async function role(cookie, value, bindings)
{
    return handleSession(request("/api/session",
    {
        role: value
    }, cookie), bindings);
}
async function call(cookie, action, payload, bindings)
{
    return handlePlatform(request("/api/platform",
    {
        action,
        payload
    }, cookie), bindings);
}

function uploadRequest(cookie, kind = "item", content = new Uint8Array(Buffer.from(imageFixtures.png, 'base64')), mime = "image/png")
{
    const form = new FormData();
    form.set("kind", kind);
    form.set("file", new File([content], "photo.png",
    {
        type: mime
    }));
    return new Request("https://campus.test/api/upload",
    {
        method: "POST",
        headers:
        {
            Cookie: cookie
        },
        body: form
    });
}
test("\u6D4F\u89C8\u5668\u7531HttpOnly\u968F\u673A\u4F1A\u8BDD\u9694\u79BB\uFF0C\u8BBF\u5BA2\u76EE\u5F55\u54CD\u5E94\u4E0D\u5305\u542B\u4EF7\u683C\u6216\u5B8C\u6574\u72B6\u6001", async function isolateBrowserWorkspaces()
{
    const state = fixture();
    const first = await handleSession(request("/api/session"), state.bindings);
    const setCookie = first.headers.get("Set-Cookie");
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Lax/);
    assert.match(setCookie, /Secure/);
    const one = setCookie.split(";")[0];
    const two = await browser(state.bindings);
    assert.notEqual(one, two);
    await role(one, "borrower", state.bindings);
    assert.equal((await (await handleSession(request("/api/session", void 0, two), state.bindings)).json()).role, "guest");
    const publicResult = await (await call(two, "getCatalog",
    {
    }, state.bindings)).json();
    assert.equal(publicResult.items.length, 2);
    for (const item of publicResult.items)
    {
        for (const key of ["dailyRentCents", "weeklyRentCents", "depositCents", "ownerId"]) assert.equal(Object.hasOwn(item, key), false);
    }
    assert.equal(Object.hasOwn(publicResult, "state"), false);
    const ownResult = await (await call(one, "getCatalog",
    {
    }, state.bindings)).json();
    assert.equal(ownResult.items.find((item) => item.id === "owner-pocket4").dailyRentCents, 4e3);
});
test("\u975E\u6CD5\u89D2\u8272\u53CA\u5BA2\u6237\u7AEF\u8EAB\u4EFD\u4E0A\u4E0B\u6587\u4E0D\u80FD\u53D6\u5F97\u8D1F\u8D23\u4EBA\u6743\u9650\u3001\u652F\u4ED8\u6216\u5185\u90E8\u7EF4\u62A4", async function blockPrivilegeInjection()
{
    const state = fixture();
    const cookie = await browser(state.bindings);
    assert.equal((await role(cookie, "admin", state.bindings)).status, 400);
    for (const action of ["adminOverview", "adminReviewItem", "runMaintenance", "payOrder", "payExtension", "paymentEvent", "recordHandoff"])
    {
        const response = await call(cookie, action,
        {
            context:
            {
                internal: true,
                userId: "platformOwner"
            },
            demo: false,
            roles: ["admin"]
        }, state.bindings);
        assert.equal(response.status, 403);
    }
    const restricted = await call(cookie, "getItem",
    {
        itemId: "owner-pocket4",
        userId: "demoBorrower",
        context:
        {
            userId: "demoBorrower"
        }
    }, state.bindings);
    assert.equal(restricted.status, 401);
    const owner = await (await call(cookie, "getAdminAccess",
    {
    }, state.bindings)).json();
    assert.equal(owner.allowed, false);
});
test("\u666E\u901A\u6D4F\u89C8\u767B\u5F55\u3001\u5DE5\u5355\u53CA\u8349\u7A3F\u53EF\u6301\u4E45\u4FDD\u5B58\uFF0C\u8BBF\u5BA2\u4E0D\u81EA\u52A8\u8BA4\u8BC1", async function persistOrdinaryOperations()
{
    const state = fixture();
    const cookie = await browser(state.bindings);
    const login = await (await call(cookie, "login",
    {
        nickname: "\u7F51\u9875\u4F53\u9A8C\u7528\u6237"
    }, state.bindings)).json();
    assert.equal(login.user.verificationStatus, "unverified");
    assert.equal(login.user.phoneMasked, "\u672C\u5730\u6F14\u793A\u53F7\u7801");
    const ticket = await (await call(cookie, "createTicket",
    {
        type: "\u79DF\u8D41\u54A8\u8BE2",
        content: "\u8BF7\u95EE\u5728\u54EA\u91CC\u53D6\u8BBE\u5907\uFF1F"
    }, state.bindings)).json();
    const list = await (await call(cookie, "listTickets",
    {
    }, state.bindings)).json();
    assert.equal(list.tickets[0].id, ticket.ticket.id);
    await role(cookie, "borrower", state.bindings);
    const saved = await (await call(cookie, "saveItem",
    {
        title: "\u5F85\u8865\u7167\u7247\u7684\u8BBE\u5907",
        description: "\u8D44\u6599\u8349\u7A3F",
        condition: "\u5F85\u8865\u5145",
        dailyRentCents: 3e3,
        depositCents: 0,
        images: [],
        coverImage: "",
        submit: false
    }, state.bindings)).json();
    assert.equal(saved.item.status, "draft");
    assert.equal((await (await call(cookie, "listMyItems",
    {
    }, state.bindings)).json()).items.length, 1);
    const isolatedCookie = await browser(state.bindings);
    await role(isolatedCookie, "borrower", state.bindings);
    assert.equal((await (await call(isolatedCookie, "listMyItems",
    {
    }, state.bindings)).json()).items.length, 0);
});
test("\u5E76\u53D1\u7248\u672C\u51B2\u7A81\u8FD4\u56DE\u660E\u786E\u91CD\u8BD5\uFF0C\u672A\u6301\u4E45\u5316\u7684\u6210\u529F\u7ED3\u679C\u4E0D\u4F1A\u56DE\u7ED9\u6D4F\u89C8\u5668", async function reportRevisionConflict()
{
    const state = fixture();
    const cookie = await browser(state.bindings);
    await role(cookie, "borrower", state.bindings);
    state.database.conflictOnce = true;
    const response = await call(cookie, "createTicket",
    {
        content: "\u8FD9\u6B21\u64CD\u4F5C\u9700\u8981\u91CD\u8BD5"
    }, state.bindings);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, "WORKSPACE_CONFLICT");
    const list = await (await call(cookie, "listTickets",
    {
    }, state.bindings)).json();
    assert.equal(list.tickets.length, 0);
});
test("\u771F\u5B9E\u56FE\u7247\u7B7E\u540D\u4E0EMIME\u53CA\u5927\u5C0F\u6821\u9A8C\uFF0C\u8BBF\u5BA2\u548C\u5047\u56FE\u7247\u4E0D\u80FD\u4E0A\u4F20", async function validateImageUploads()
{
    const state = fixture();
    const cookie = await browser(state.bindings);
    assert.equal((await handleUpload(uploadRequest(cookie), state.bindings)).status, 401);
    await role(cookie, "borrower", state.bindings);
    assert.equal((await handleUpload(uploadRequest(cookie, "item", new TextEncoder().encode("<script>fake<\/script>")), state.bindings)).status, 415);
    assert.equal((await handleUpload(uploadRequest(cookie, "item", new Uint8Array([255, 216, 255]), "image/png"), state.bindings)).status, 415);
    assert.equal((await handleUpload(uploadRequest(cookie, "item", new Uint8Array(10 * 1024 * 1024 + 1)), state.bindings)).status, 413);
    const uploaded = await (await handleUpload(uploadRequest(cookie), state.bindings)).json();
    assert.match(uploaded.fileId, /^\/api\/files\/public\/demoBorrower\/item\//);
    assert.equal(uploaded.fileId.includes(cookie.split("=")[1]), false);
    assert.equal(state.bucket.objects.size, 1);
});
test("\u79C1\u5BC6\u6750\u6599\u7ED1\u5B9A\u6D4F\u89C8\u5668\u4E0E\u5F53\u524D\u8EAB\u4EFD\uFF0C\u8BBE\u5907\u56FE\u53EF\u516C\u5F00\u8BFB\u53D6\u4E14\u4E0D\u80FD\u8DE8\u6D4F\u89C8\u5668\u7ED1\u5B9A\u4E3A\u5C01\u9762", async function enforceR2Ownership()
{
    const state = fixture();
    const one = await browser(state.bindings);
    const two = await browser(state.bindings);
    await role(one, "borrower", state.bindings);
    await role(two, "borrower", state.bindings);
    const privateFile = await (await handleUpload(uploadRequest(one, "verification"), state.bindings)).json();
    const privatePath = privateFile.fileId.slice("/api/files/".length).split("/");
    assert.equal((await handleFile(request(privateFile.fileId, void 0, one), privatePath, state.bindings)).status, 200);
    assert.equal((await handleFile(request(privateFile.fileId, void 0, two), privatePath, state.bindings)).status, 403);
    await role(one, "pending", state.bindings);
    assert.equal((await handleFile(request(privateFile.fileId, void 0, one), privatePath, state.bindings)).status, 403);
    await role(one, "borrower", state.bindings);
    const publicFile = await (await handleUpload(uploadRequest(one), state.bindings)).json();
    assert.equal((await handleFile(request(publicFile.fileId), publicFile.fileId.slice("/api/files/".length).split("/"), state.bindings)).status, 200);
    const payload =
    {
        title: "\u6709\u5B9E\u62CD\u7684\u8BBE\u5907",
        description: "\u8BBE\u5907\u8D44\u6599",
        condition: "\u8BB0\u5F55\u72B6\u6001",
        dailyRentCents: 3e3,
        depositCents: 0,
        images: [publicFile.fileId],
        coverImage: publicFile.fileId,
        submit: true
    };
    assert.equal((await call(two, "saveItem", payload, state.bindings)).status, 403);
    assert.equal((await call(one, "saveItem", payload, state.bindings)).status, 200);
});
test("\u8BA4\u8BC1\u6750\u6599\u4EC5\u672C\u6D4F\u89C8\u7528\u6237\u53EF\u63D0\u4EA4\uFF0C\u5BA1\u6838\u72B6\u6001\u4E0D\u4F2A\u9020\u4E3A\u901A\u8FC7", async function persistRealFormStates()
{
    const state = fixture();
    const cookie = await browser(state.bindings);
    await call(cookie, "login",
    {
        nickname: "\u51C6\u5907\u8BA4\u8BC1\u7684\u540C\u5B66"
    }, state.bindings);
    const file = await (await handleUpload(uploadRequest(cookie, "verification"), state.bindings)).json();
    const response = await call(cookie, "submitVerification",
    {
        realName: "\u6D4B\u8BD5\u540C\u5B66",
        identityType: "student",
        ageBand: "adult",
        proofFiles: [file.fileId]
    }, state.bindings);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).user.verificationStatus, "pending");
    const catalog = await (await call(cookie, "getCatalog",
    {
    }, state.bindings)).json();
    assert.equal(catalog.verified, false);
    assert.ok(catalog.items.every((item) => item.dailyRentCents === void 0));
});
test("\u8DE8\u7AD9POST\u548C\u672A\u77E5\u6587\u4EF6\u8DEF\u5F84\u53D7\u9650\uFF0C\u7F3A\u5C11\u5B58\u50A8\u7ED1\u5B9A\u660E\u786E\u5931\u8D25", async function rejectMalformedRequests()
{
    const state = fixture();
    const crossOrigin = new Request("https://campus.test/api/session",
    {
        method: "POST",
        headers:
        {
            Origin: "https://elsewhere.test",
            "Content-Type": "application/json"
        },
        body: JSON.stringify(
        {
            role: "borrower"
        })
    });
    assert.equal((await handleSession(crossOrigin, state.bindings)).status, 403);
    assert.equal((await handleFile(request("/api/files/private/x"), ["private", "..", "x"], state.bindings)).status, 404);
    assert.equal((await handleSession(request("/api/session"),
    {
    })).status, 503);
});


test('完整PNG、JPEG、渐进JPEG、WebP和GIF图片可以上传，截断或伪文件被拒绝', async function rejectTruncatedImages()
{
    const state = fixture();
    const cookie = await browser(state.bindings);
    await role(cookie, 'borrower', state.bindings);
    const types =
    {
        png: 'image/png',
        jpeg: 'image/jpeg',
        progressiveJpeg: 'image/jpeg',
        webp: 'image/webp',
        losslessWebp: 'image/webp',
        gif: 'image/gif',
        animatedGif: 'image/gif',
        animatedWebp: 'image/webp'
    };
    for (const [name, mime] of Object.entries(types))
    {
        const content = new Uint8Array(Buffer.from(imageFixtures[name], 'base64'));
        const valid = await handleUpload(uploadRequest(cookie, 'item', content, mime), state.bindings);
        assert.equal(valid.status, 201, name + ' should be accepted');
        const truncated = await handleUpload(uploadRequest(cookie, 'item', content.subarray(0, content.length - 1), mime), state.bindings);
        assert.equal(truncated.status, 415, name + ' truncated file should be rejected');
    }
    const spoofed = [
        [new Uint8Array([137,80,78,71,13,10,26,10,0]), 'image/png'],
        [new Uint8Array([255,216,255,217]), 'image/jpeg'],
        [new TextEncoder().encode('RIFF0000WEBP'), 'image/webp'],
        [new TextEncoder().encode('GIF89a'), 'image/gif']
    ];
    for (const [content, mime] of spoofed)
    {
        const response = await handleUpload(uploadRequest(cookie, 'item', content, mime), state.bindings);
        assert.equal(response.status, 415);
    }
    const corruptPng = new Uint8Array(Buffer.from(imageFixtures.png, 'base64'));
    new DataView(corruptPng.buffer).setUint32(8, 4096);
    assert.equal((await handleUpload(uploadRequest(cookie, 'item', corruptPng), state.bindings)).status, 415);
    const realJpeg = new Uint8Array(Buffer.from(imageFixtures.jpeg, 'base64'));
    assert.equal((await handleUpload(uploadRequest(cookie, 'item', realJpeg, 'image/png'), state.bindings)).status, 415);
});
