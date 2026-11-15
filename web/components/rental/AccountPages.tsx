'use client';

import {useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode} from 'react';
import {useSearchParams} from 'next/navigation';
import {call, setDemoRole, uploadFile, money, type DemoRole, type Entity} from '../../lib/rental/client';
import {usePlatform, useResource} from '../../lib/rental/context';
import {PageHeading, Button, EmptyState, ResourceState} from './Ui';
import {SketchIcon} from './Sketch';
import './account.css';

type FieldErrors = Record<string, string>;
const itemStatuses: Record<string, string> = {draft: '草稿', pending: '待审核', approved: '已上架', rejected: '需补充资料', paused: '已暂停'};

function failureMessage(reason: unknown)
{
    return reason instanceof Error ? reason.message : '暂时没有完成，请再试一次。';
}

function isEquipmentPhoto(value: unknown): value is string
{
    if (typeof value !== 'string' || !value.trim()) return false;
    let decoded = value;
    for (let index = 0; index < 3; index += 1)
    {
        try
        {
            const next = decodeURIComponent(decoded);
            if (next === decoded) break;
            decoded = next;
        }
        catch
        {
            return false;
        }
    }
    return !/placeholder|(?:^|\/)assets\/(?:products|icons)\/|(?:^|\/)(?:verification|evidence|private)(?:\/|$)/i.test(decoded);
}

function identityLabel(user: Entity | null, demo: boolean)
{
    if (!user) return '访客浏览';
    if (user.verificationStatus === 'pending') return '认证资料审核中';
    if (user.verificationStatus === 'rejected') return '认证需补充资料';
    if (user.verificationStatus === 'approved') return demo ? '本地浏览身份' : '校内认证已通过';
    return '待完成校内认证';
}

function isoDate(value: number)
{
    return new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit'}).format(new Date(value));
}

function Field({label, error, children, hint}: {label: string; error?: string; children: ReactNode; hint?: string})
{
    return <div className="field-group"><label className="field-label">{label}{children}</label>{hint && <p className="field-hint">{hint}</p>}{error && <p className="field-error" role="alert">{error}</p>}</div>;
}

function ErrorNote({message}: {message: string})
{
    return message ? <div className="callout form-error-summary" role="alert">{message}</div> : null;
}

function AccessPanel({title = '先认识一下，再开始租赁。', accountOnly = false}: {title?: string; accountOnly?: boolean})
{
    const {session, guard, navigate} = usePlatform();
    return <section className="page-shell account-pages account-gate"><PageHeading eyebrow="校园租赁" title={title} description={session.user ? '完成校内认证后，就可以管理设备和租赁。浏览设备展示不受影响。' : '登录后管理你的资料、设备和租赁。你也可以继续逛逛。'}/><div className="panel"><SketchIcon name="user" size={64}/><p>{accountOnly ? '登录后即可查看账户资料。' : '这项操作需要已通过认证的校内身份。'}</p><div className="toolbar"><Button onClick={() => accountOnly ? navigate('/login') : guard()}>{session.user ? '查看认证进度' : '去登录'}</Button><Button secondary onClick={() => navigate('/')}>继续浏览</Button></div></div></section>;
}

function PhotoPicker({label, description, files, max, kind = 'item', uploading, disabled, onUploading, onChange, onError, allowRemove = true, children}: {label: string; description?: string; files: string[]; max: number; kind?: string; uploading: boolean; disabled: boolean; onUploading: (value: boolean) => void; onChange: (files: string[]) => void; onError: (value: string) => void; allowRemove?: boolean; children?: (file: string, index: number) => ReactNode})
{
    async function choosePhotos(event: ChangeEvent<HTMLInputElement>)
    {
        const input = event.currentTarget;
        const selected = Array.from(input.files || []).slice(0, max === 1 ? 1 : Math.max(0, max - files.length));
        if (!selected.length) return;
        onError('');
        onUploading(true);
        let next = max === 1 ? [] : files.slice();
        const failures: string[] = [];
        try
        {
            for (const file of selected)
            {
                if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type))
                {
                    failures.push('请使用 JPEG、PNG 或 WebP 图片。');
                    continue;
                }
                if (file.size > 10 * 1024 * 1024)
                {
                    failures.push('每张图片请控制在10MB以内。');
                    continue;
                }
                try
                {
                    const fileId = await uploadFile(file, kind);
                    next = Array.from(new Set(next.concat(fileId)));
                    onChange(next);
                }
                catch (reason)
                {
                    failures.push(failureMessage(reason));
                }
            }
        }
        finally
        {
            onUploading(false);
            input.value = '';
            if (failures.length) onError(Array.from(new Set(failures)).join(' ') + ' 已上传的图片已保留，可以重新选择失败的图片。');
        }
    }
    return <div className={`account-photo-picker ${max === 1 ? 'single-photo-picker' : 'gallery-photo-picker'}`}>
        <div className="photo-picker-heading"><h3>{label}</h3><span>{files.length} / {max}</span></div>
        {files.length > 0 && <div className="photo-grid">{files.map((file, index) => <div className="photo-tile" key={file}>
            <a className="upload-preview" href={file} target="_blank" rel="noreferrer"><img src={file} alt={`${label}第${index + 1}张`}/><span>预览照片</span></a>
            <div className="photo-actions">{allowRemove && <Button secondary type="button" disabled={disabled} onClick={() => onChange(files.filter((_, fileIndex) => fileIndex !== index))} aria-label={`移除${label}第${index + 1}张`}>移除</Button>}{children?.(file, index)}</div>
        </div>)}</div>}
        {(max === 1 || files.length < max) && <label className={`upload-zone ${disabled ? 'is-disabled' : ''} ${files.length ? 'has-photos' : ''}`}>
            <SketchIcon name={label.includes('头像') ? 'user' : max === 1 ? 'camera' : 'upload'} size={max === 1 ? 46 : 48}/>
            <strong>{uploading ? '正在上传，请稍候…' : `${max === 1 && files.length ? '更换' : '上传'}${label}`}</strong>
            <span>{label.includes('头像') ? '选择清楚、合适的个人头像' : max > 1 ? `最多${max}张，点击选择照片` : '清楚展示设备的完整外观'}</span>
            <input aria-label={`${max === 1 && files.length ? '更换' : '上传'}${label}`} type="file" accept="image/jpeg,image/png,image/webp" multiple={max > 1} disabled={disabled} onChange={choosePhotos}/>
        </label>}
        {description && <p className="field-hint photo-picker-description">{description}</p>}
        <p className="photo-format-note">JPEG / PNG / WebP · 单张不超过10MB</p>
    </div>;
}

function AccountDrawing({compact = false}: {compact?: boolean})
{
    return <div className={`account-drawing ${compact ? 'is-compact' : ''}`} aria-hidden="true"><svg viewBox="0 0 290 250" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 226C94 223 177 231 267 225M34 233C102 230 177 234 247 231"/>
        <path d="M76 162 95 141 136 142 150 161 218 160 222 219 64 220 61 164Z" fill="var(--account-paper)"/>
        <path d="M84 170 101 151 127 152 141 169M70 173 78 173M193 174 207 174M67 198 83 199M200 203 211 202"/>
        <path d="M133 175C165 155 196 179 184 204 167 234 127 216 130 191 130 183 132 179 133 175Z"/>
        <path d="M147 179C170 168 188 190 173 207 156 226 133 202 144 187M162 183C172 185 176 191 171 198"/>
        <path d="M64 217C51 168 47 114 57 62M54 119C19 105 18 73 25 63 52 72 61 94 54 119ZM51 147C72 128 89 125 100 130 93 154 70 166 54 159M55 91C73 71 75 44 67 29 50 44 45 71 55 91M52 182C26 170 13 149 18 136 42 146 53 159 54 176"/>
        <path d="M32 76 51 108M85 138 59 154M62 45 56 78M27 148 49 172" strokeWidth="1"/>
        <path d="M189 79C205 57 226 58 237 72M229 59 240 73 225 80M206 111 215 102M222 117 237 117M196 94 198 84"/>
        <path d="M112 57 117 44 124 57 138 62 124 67 120 81 115 68 102 63Z"/>
    </svg></div>;
}

export function ProfilePage()
{
    const {session, refreshSession, navigate, guard, notify} = usePlatform();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const user = session.user;
    async function switchRole(role: DemoRole)
    {
        if (busy) return;
        setBusy(true);
        setError('');
        try
        {
            await setDemoRole(role);
            await refreshSession();
            notify('体验身份已切换');
        }
        catch (reason)
        {
            setError(failureMessage(reason));
        }
        finally
        {
            setBusy(false);
        }
    }
    const links = [{title: '我的设备', text: '照片、档期和上架进度', path: '/my-items', icon: 'camera'}, {title: '平台通知', text: '订单与认证的新消息', path: '/messages', icon: 'bell'}, {title: '优惠券', text: '查看实际可用的优惠', path: '/coupons', icon: 'note'}, {title: '客服与申诉', text: '把问题交给平台处理', path: '/support', icon: 'headphones'}];
    return <section className="page-shell account-pages account-profile">
        <PageHeading eyebrow="我的账户" title="我的租赁" description="设备、租期与消息，在这里安排好。"/>
        <div className="profile-layout">
            <aside className="profile-identity">
                <div className="profile-avatar">{user?.avatar ? <img src={user.avatar} alt="个人头像"/> : <SketchIcon name="user" size={40}/>}</div>
                <h2>{user?.nickname || '你好，同学。'}</h2><p className="identity-state"><span/>{identityLabel(user, session.demo)}</p>
                <p className="identity-description">{session.demo && user ? '本地浏览，未进行真实身份认证。' : user ? user.phoneMasked || '联系方式仅用于平台服务' : '先逛逛，遇到需要的好物再登录。'}</p>
                <div className="identity-actions"><Button onClick={() => navigate(user ? '/verification' : '/login')}>{user ? '查看校内认证' : '登录 / 进入体验'}<SketchIcon name="arrow" size={18}/></Button><button className="account-text-link" onClick={() => user ? navigate('/account') : guard()}>账户设置<SketchIcon name="arrow" size={16}/></button></div>
                <AccountDrawing compact/>
            </aside>
            <div className="profile-workspace">
                <div className="profile-section-title"><h2>我的租赁</h2><span>每一程，都有记录</span></div>
                <div className="profile-order-entries">
                    <button className="profile-order-entry" onClick={() => guard() && navigate('/orders?role=borrower')}><span className="entry-number">01</span><SketchIcon name="bag" size={36}/><h3>我租入的</h3><p>领取、归还与押金进度</p><span className="entry-action">查看订单<SketchIcon name="arrow" size={20}/></span></button>
                    <button className="profile-order-entry" onClick={() => guard() && navigate('/orders?role=owner')}><span className="entry-number">02</span><SketchIcon name="camera" size={36}/><h3>我租出的</h3><p>确认档期、交付与取回</p><span className="entry-action">查看订单<SketchIcon name="arrow" size={20}/></span></button>
                </div>
                <div className="profile-section-title"><h2>常用服务</h2></div>
                <div className="profile-service-grid">{links.map(link => <button key={link.path} className="profile-service-entry" onClick={() => guard() && navigate(link.path)}><SketchIcon name={link.icon} size={26}/><span><strong>{link.title}</strong><small>{link.text}</small></span><SketchIcon name="arrow" size={18}/></button>)}</div>
                <div className="profile-other-links"><button onClick={() => navigate('/rules?type=rental')}>规则、协议与隐私<SketchIcon name="arrow" size={16}/></button><button onClick={() => navigate('/admin')}>负责人后台<SketchIcon name="arrow" size={16}/></button></div>
                {session.demo && <details className="account-demo"><summary>本地体验身份<span>{identityLabel(user, true)}</span></summary><p>可体验公开浏览、待认证与普通求租流程。负责人权限仍由服务端核验。</p><div className="tabs">{([{id: 'guest', label: '访客'}, {id: 'pending', label: '待认证'}, {id: 'borrower', label: '普通求租'}] as const).map(role => <Button secondary key={role.id} disabled={busy} aria-pressed={session.role === role.id} onClick={() => switchRole(role.id)}>{role.label}</Button>)}</div><ErrorNote message={error}/></details>}
            </div>
        </div>
    </section>;
}

export function LoginPage()
{
    const {session, refreshSession, navigate} = usePlatform();
    const [consent, setConsent] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    async function enter(role: DemoRole)
    {
        if (busy) return;
        if (!consent)
        {
            setError('请先阅读服务协议和隐私说明，并确认勾选。');
            return;
        }
        setBusy(true);
        setError('');
        try
        {
            await setDemoRole(role);
            await refreshSession();
            navigate(role === 'pending' ? '/verification' : '/my');
        }
        catch (reason)
        {
            setError(failureMessage(reason));
        }
        finally
        {
            setBusy(false);
        }
    }
    return <section className="page-shell account-pages account-login">
        <div className="account-entry-copy"><PageHeading eyebrow="珠海校区 · 校园租赁" title="登录，让好物相遇。" description="一个校园，把闲置用起来。"/><AccountDrawing/><p className="entry-note">闲置的下一站，<br/>也许正是别人需要的日常。</p></div>
        <div className="account-entry-form">
            <span className="entry-form-kicker">从这里开始</span><h2>进入校园租赁</h2><p className="entry-form-description">管理你的设备与租赁，<br/>让校园里的好物继续流动。</p>
            <div className="entry-identity-note"><SketchIcon name="user" size={24}/><div><strong>网站本地体验</strong><span>浏览身份与正式校内认证分开表达。</span></div></div>
            <label className="inline-checkbox"><input type="checkbox" checked={consent} disabled={busy} onChange={event => {setConsent(event.target.checked); setError('');}}/><span>我已阅读并同意 <a href="/rules?type=service">《平台服务协议》</a> 与 <a href="/rules?type=privacy">《隐私说明》</a></span></label>
            <ErrorNote message={error}/>
            <div className="entry-login-actions"><Button disabled={busy || !session.demo} onClick={() => enter('borrower')}>{busy ? '正在进入…' : '进入普通求租体验'}<SketchIcon name="arrow" size={19}/></Button><Button secondary disabled={busy || !session.demo} onClick={() => enter('pending')}>体验待认证流程</Button><button className="account-text-link" disabled={busy} onClick={() => navigate('/')}>先逛一逛<SketchIcon name="arrow" size={16}/></button></div>
            {!session.demo && <p className="callout">正式登录入口尚未开通，请稍后再来。</p>}
            <p className="entry-auth-boundary">正式微信登录与手机号核验尚未接入。体验身份不代表真实校内认证，实际预约仍受权限与服务状态限制。</p>
        </div>
    </section>;
}

export function VerificationPage()
{
    const {session, refreshSession, navigate, notify} = usePlatform();
    const [realName, setRealName] = useState('');
    const [identityType, setIdentityType] = useState('student');
    const [ageBand, setAgeBand] = useState('adult');
    const [proofFiles, setProofFiles] = useState<string[]>([]);
    const [consent, setConsent] = useState(false);
    const [guardianConsent, setGuardianConsent] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [errors, setErrors] = useState<FieldErrors>({});
    const submitting = useRef(false);
    const formRef = useRef<HTMLFormElement>(null);
    const user = session.user;
    async function submit(event: FormEvent)
    {
        event.preventDefault();
        if (busy || uploading || submitting.current) return;
        const next: FieldErrors = {};
        if (!realName.trim()) next.realName = '请填写与证明一致的姓名。';
        if (!proofFiles.length) next.proofFiles = '请上传校内身份证明。';
        if (!consent) next.consent = '请确认资料用途与真实性。';
        if (ageBand === 'minor' && !guardianConsent) next.guardianConsent = '请确认配合监护或代理核验。';
        setErrors(next);
        if (Object.keys(next).length)
        {
            requestAnimationFrame(() => formRef.current?.querySelector('.field-error')?.scrollIntoView({block: 'center'}));
            return;
        }
        submitting.current = true;
        setBusy(true);
        setError('');
        try
        {
            await call('submitVerification', {realName: realName.trim(), identityType, ageBand, proofFiles, guardianConsent});
            await refreshSession();
            notify('认证资料已提交，等待平台审核');
        }
        catch (reason)
        {
            setError(failureMessage(reason));
        }
        finally
        {
            submitting.current = false;
            setBusy(false);
        }
    }
    return <section className="page-shell account-pages account-verification"><PageHeading eyebrow="校内身份认证" title="同一个校园，安心租用。" description="学生、教职工与校内工作人员均可申请。证明资料仅供平台审核。"/>{!user ? <div className="panel"><p>请先登录，再提交校内身份资料。</p><Button onClick={() => navigate('/login')}>前往登录</Button></div> : user.verificationStatus === 'approved' ? <div className="panel"><SketchIcon name="check" size={64}/><h2>{session.demo ? '本地浏览身份已启用' : '校内认证已通过'}</h2><p>{session.demo ? '可体验普通页面和价格展示，未完成正式身份核验。' : '现在可以查看租金、发布设备和申请租赁。'}</p><Button onClick={() => navigate('/')}>去看设备</Button></div> : user.verificationStatus === 'pending' ? <div className="panel"><SketchIcon name="calendar" size={64}/><h2>认证审核中</h2><p>资料已提交。平台核验后会通过通知更新结果，期间仍可浏览设备展示。</p><div className="toolbar"><Button secondary onClick={() => refreshSession().catch(reason => setError(failureMessage(reason)))}>刷新进度</Button><Button onClick={() => navigate('/')}>继续浏览</Button></div><ErrorNote message={error}/></div> : <form ref={formRef} onSubmit={submit} noValidate><fieldset disabled={busy || uploading}><div className="panel">{user.verificationStatus === 'rejected' && <div className="callout">{user.verificationReason || '请按审核意见补充资料。'}</div>}<h2 className="section-heading">身份资料</h2><div className="form-grid"><Field label="姓名" error={errors.realName}><input value={realName} maxLength={80} required aria-invalid={Boolean(errors.realName)} onChange={event => setRealName(event.target.value)}/></Field><Field label="校内身份"><select value={identityType} onChange={event => setIdentityType(event.target.value)}><option value="student">在校学生</option><option value="staff">教职工</option><option value="worker">校内工作人员</option></select></Field><Field label="年龄情况"><select value={ageBand} onChange={event => setAgeBand(event.target.value)}><option value="adult">已满18周岁</option><option value="minor">未满18周岁</option></select></Field></div><PhotoPicker label="校内身份证明" description="校园卡、学生证或工作证明；保留姓名与校内关系，遮挡无关资料。仅供审核人员查看。" files={proofFiles} max={3} kind="verification" uploading={uploading} disabled={busy || uploading} onUploading={setUploading} onChange={setProofFiles} onError={setError}/>{errors.proofFiles && <p className="field-error" role="alert">{errors.proofFiles}</p>}</div><div className="panel">{ageBand === 'minor' && <><label className="inline-checkbox"><input type="checkbox" checked={guardianConsent} onChange={event => setGuardianConsent(event.target.checked)}/><span>我愿意配合平台核实监护同意或代理安排，完成前不进行交易。</span></label>{errors.guardianConsent && <p className="field-error" role="alert">{errors.guardianConsent}</p>}</>}<label className="inline-checkbox"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)}/><span>我确认资料真实，同意仅用于校内身份审核。</span></label>{errors.consent && <p className="field-error" role="alert">{errors.consent}</p>}<ErrorNote message={error}/><Button type="submit" disabled={busy || uploading}>{uploading ? '材料上传中…' : busy ? '正在提交…' : '提交认证申请'}</Button></div></fieldset></form>}<p><a href="/rules?type=privacy">查看隐私说明</a></p></section>;
}

type ItemForm = {title: string; category: string; model: string; description: string; condition: string; serialNumber: string; accessories: string; existingDamage: string; dailyRent: string; weeklyRent: string; weeklyPricingMode: string; depositMode: string; depositAmount: string};
const emptyItem: ItemForm = {title: '', category: '', model: '', description: '', condition: '', serialNumber: '', accessories: '', existingDamage: '', dailyRent: '', weeklyRent: '', weeklyPricingMode: 'bestPrice', depositMode: '', depositAmount: ''};

export function PublishPage()
{
    const {session} = usePlatform();
    const itemId = useSearchParams().get('itemId') || '';
    if (!session.user || session.user.verificationStatus !== 'approved') return <AccessPanel title="让闲置，派上用场。"/>;
    return <PublishEditor key={`${session.user.id}:${itemId}`} itemId={itemId}/>;
}

function PublishEditor({itemId}: {itemId: string})
{
    const {guard, navigate, notify} = usePlatform();
    const [form, setForm] = useState<ItemForm>(emptyItem);
    const [images, setImages] = useState<string[]>([]);
    const [coverImage, setCoverImage] = useState('');
    const [unavailable, setUnavailable] = useState<Entity[]>([]);
    const [blockedDate, setBlockedDate] = useState(() => isoDate(Date.now() + 86400000));
    const [ownership, setOwnership] = useState(false);
    const [loading, setLoading] = useState(Boolean(itemId));
    const [loadError, setLoadError] = useState('');
    const [loadVersion, setLoadVersion] = useState(0);
    const [uploading, setUploading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [errors, setErrors] = useState<FieldErrors>({});
    const submitting = useRef(false);
    const formRef = useRef<HTMLFormElement>(null);
    const stageRef = useRef<HTMLDivElement>(null);
    const [activeStep, setActiveStep] = useState(0);
    useEffect(() =>
    {
        if (!itemId) return;
        let active = true;
        setLoading(true);
        setLoadError('');
        call('listMyItems').then(result =>
        {
            if (!active) return;
            const item = (result.items || []).find((value: Entity) => value.id === itemId);
            if (!item) throw new Error('没有找到可编辑的设备。');
            setForm({title: item.title || '', category: item.category || '', model: item.model || '', description: item.description || '', condition: item.condition || '', serialNumber: item.serialNumber || '', accessories: item.accessories || '', existingDamage: item.existingDamage || '', dailyRent: money(item.dailyRentCents), weeklyRent: money(item.weeklyRentCents), weeklyPricingMode: item.weeklyPricingMode || 'bestPrice', depositMode: Number.isSafeInteger(item.depositCents) ? item.depositCents ? 'custom' : 'free' : '', depositAmount: item.depositCents ? money(item.depositCents) : ''});
            setImages((item.images || []).filter(isEquipmentPhoto));
            setCoverImage(isEquipmentPhoto(item.coverImage) ? item.coverImage : '');
            setUnavailable(item.unavailable || []);
            setOwnership(true);
        }).catch(reason => {if (active) setLoadError(failureMessage(reason));}).finally(() => {if (active) setLoading(false);});
        return () => {active = false;};
    }, [itemId, loadVersion]);
    function updateField(name: keyof ItemForm, value: string)
    {
        setForm(current => ({...current, [name]: value}));
        setErrors(current => ({...current, [name]: ''}));
    }
    function addBlockedDate()
    {
        const startAt = Date.parse(`${blockedDate}T00:00:00+08:00`);
        if (!Number.isFinite(startAt)) return setError('请选择有效的日期。');
        if (!unavailable.some(value => value.startAt === startAt)) setUnavailable(current => current.concat({startAt, endAt: startAt + 86400000}));
    }
    async function save(submit: boolean)
    {
        if (busy || uploading || submitting.current || !guard()) return;
        const next: FieldErrors = {};
        const pricePattern = /^\d+(\.\d{1,2})?$/;
        const dailyRentCents = Math.round(Number(form.dailyRent) * 100);
        const weeklyRentCents = form.weeklyRent === '' ? null : Math.round(Number(form.weeklyRent) * 100);
        const depositCents = form.depositMode === 'free' ? 0 : Math.round(Number(form.depositAmount) * 100);
        if (!form.title.trim()) next.title = '请填写设备名称。';
        if (!form.description.trim()) next.description = '请填写设备说明。';
        if (!form.condition.trim()) next.condition = '请填写设备功能和外观状态。';
        if (!pricePattern.test(form.dailyRent) || dailyRentCents <= 0 || !Number.isSafeInteger(dailyRentCents)) next.dailyRent = '请填写有效的每日租金，最多两位小数。';
        if (form.weeklyRent && (!pricePattern.test(form.weeklyRent) || !weeklyRentCents || !Number.isSafeInteger(weeklyRentCents))) next.weeklyRent = '请填写有效的每周租金，或留空。';
        if (!form.depositMode) next.depositMode = '请选择押金方式。';
        if (form.depositMode === 'custom' && (!pricePattern.test(form.depositAmount) || depositCents < 0 || depositCents > dailyRentCents || !Number.isSafeInteger(depositCents))) next.depositAmount = '押金需为有效金额，且不超过一天租金。';
        if (submit && !images.some(isEquipmentPhoto)) next.images = '请至少上传一张设备实拍照片。';
        if (submit && !isEquipmentPhoto(coverImage)) next.coverImage = '请上传封面图，或从设备照片中明确设为封面。';
        if (submit && !ownership) next.ownership = '请确认设备出租权属。';
        setErrors(next);
        if (Object.keys(next).length)
        {
            setError('请检查标出的资料，填写内容和已上传照片已保留。');
            setActiveStep(next.coverImage || next.images ? 0 : next.title || next.description || next.condition ? 1 : 2);
            requestAnimationFrame(() => formRef.current?.querySelector('.field-error')?.scrollIntoView({block: 'center'}));
            return;
        }
        submitting.current = true;
        setBusy(true);
        setError('');
        try
        {
            await call('saveItem', {itemId: itemId || undefined, title: form.title.trim(), category: form.category.trim() || '其他', model: form.model.trim(), description: form.description.trim(), condition: form.condition.trim(), serialNumber: form.serialNumber.trim(), accessories: form.accessories.trim(), existingDamage: form.existingDamage.trim(), images, coverImage, dailyRentCents, weeklyRentCents, weeklyPricingMode: form.weeklyPricingMode, depositCents, unavailable: unavailable.map(({startAt, endAt}) => ({startAt, endAt})), ownershipConfirmed: ownership, submit});
            notify(submit ? '已提交审核，审核通过后上架' : '草稿已保存');
            navigate('/my-items');
        }
        catch (reason)
        {
            setError(failureMessage(reason));
        }
        finally
        {
            submitting.current = false;
            setBusy(false);
        }
    }
    function field(name: keyof ItemForm, label: string, options: {hint?: string; multiline?: boolean; numeric?: boolean; maxLength?: number} = {})
    {
        return <Field label={label} error={errors[name]} hint={options.hint}>{options.multiline ? <textarea value={form[name]} maxLength={options.maxLength || 1000} rows={4} onChange={event => updateField(name, event.target.value)} aria-invalid={Boolean(errors[name])}/> : <input value={form[name]} inputMode={options.numeric ? 'decimal' : undefined} maxLength={options.maxLength || 80} onChange={event => updateField(name, event.target.value)} aria-invalid={Boolean(errors[name])}/>}</Field>;
    }
    if (loading || loadError) return <section className="page-shell account-pages account-publish"><PageHeading title="编辑设备"/><ResourceState loading={loading} error={loadError} reload={() => setLoadVersion(value => value + 1)}/></section>;
    const photoReady = isEquipmentPhoto(coverImage) && images.some(isEquipmentPhoto);
    const detailsReady = Boolean(form.title.trim() && form.description.trim() && form.condition.trim());
    const priceReady = Boolean(/^\d+(\.\d{1,2})?$/.test(form.dailyRent) && Number(form.dailyRent) > 0 && (form.depositMode === 'free' || form.depositMode === 'custom' && /^\d+(\.\d{1,2})?$/.test(form.depositAmount) && Number(form.depositAmount) <= Number(form.dailyRent)));
    const steps = [{title: '照片与封面', note: photoReady ? '已补齐' : '展示好物的真实模样', ready: photoReady}, {title: '设备资料', note: detailsReady ? '已填写' : '说说它的型号与状态', ready: detailsReady}, {title: '租金与档期', note: priceReady ? '已填写' : '设好费用与可租时间', ready: priceReady}];
    function openStep(index: number)
    {
        if (busy || uploading) return;
        setActiveStep(index);
        requestAnimationFrame(() => stageRef.current?.scrollIntoView({block: 'start'}));
    }
    return <section className="page-shell account-pages account-publish">
        <PageHeading title={itemId ? '编辑这件好物' : '发布一件好物'} description="拍得清楚，借得放心。"/>
        <div className="publish-studio">
            <aside className="publish-progress">
                <nav aria-label="发布步骤"><ol>{steps.map((step, index) => <li key={step.title} className={activeStep === index ? 'is-active' : ''}><button type="button" disabled={busy || uploading} onClick={() => openStep(index)} aria-current={activeStep === index ? 'step' : undefined}><span className="step-number">{String(index + 1).padStart(2, '0')}</span><span className="step-copy"><strong>{step.title}</strong><small>{step.note}</small></span>{step.ready && activeStep !== index && <SketchIcon name="check" size={16}/>}</button></li>)}</ol></nav>
                <AccountDrawing compact/>
                <p className="progress-footnote">不用一次填完。<br/>已填写的内容可以保存为草稿。</p>
            </aside>
            <div className="publish-stage" ref={stageRef}>
                <form ref={formRef} noValidate onSubmit={event => {event.preventDefault(); if (activeStep < 2) openStep(activeStep + 1); else save(true);}}>
                    <fieldset disabled={busy || uploading}>
                        <div className="publish-step" key={activeStep}>
                            {activeStep === 0 && <>
                                <div className="publish-step-heading"><span>01 / 照片与封面</span><h2>先给好物拍个照</h2><p>上传一张清晰的封面，再补充设备实拍，让同学更快了解你的闲置。</p></div>
                                <div className="publish-photo-columns">
                                    <div><PhotoPicker label="封面图" description="封面为必填项，可单独上传，也可从实拍中明确设定。" files={coverImage ? [coverImage] : []} max={1} uploading={uploading} disabled={busy || uploading} onUploading={setUploading} onChange={files => {setCoverImage(files[0] || ''); setErrors(current => ({...current, coverImage: ''}));}} onError={setError}/>{errors.coverImage && <p className="field-error" role="alert">{errors.coverImage}</p>}</div>
                                    <div><PhotoPicker label="设备实拍" description="至少1张，最多9张。拍清外观、配件和已有损伤。" files={images} max={9} uploading={uploading} disabled={busy || uploading} onUploading={setUploading} onChange={files => {setImages(files); setErrors(current => ({...current, images: ''}));}} onError={setError}>{(file) => <Button secondary type="button" disabled={busy || uploading} aria-pressed={coverImage === file} onClick={() => {setCoverImage(file); setErrors(current => ({...current, coverImage: ''}));}}>{coverImage === file ? '当前封面' : `设为封面`}</Button>}</PhotoPicker>{errors.images && <p className="field-error" role="alert">{errors.images}</p>}</div>
                                </div>
                                <p className="publish-photo-note"><strong>拍照小提醒</strong>设备完整、光线清楚，照片中不要放入手机号、微信号或价格。</p>
                            </>}
                            {activeStep === 1 && <>
                                <div className="publish-step-heading"><span>02 / 设备资料</span><h2>把好物介绍清楚</h2><p>如实写下它的型号、配件与状态，让交接时少一点猜测。</p></div>
                                <div className="form-grid">{field('title', '设备名称', {maxLength: 80})}{field('category', '设备分类', {hint: '可自定义；留空归入“其他”。', maxLength: 40})}{field('model', '品牌与型号')}{field('serialNumber', '设备序列号（选填）', {maxLength: 100})}</div>
                                {field('description', '设备说明', {multiline: true, maxLength: 2000})}
                                <div className="form-grid">{field('condition', '功能和外观状态', {multiline: true, maxLength: 500})}{field('existingDamage', '已有损伤', {multiline: true, hint: '如无旧伤请填“无”；请如实描述并配图。'})}</div>
                                {field('accessories', '随附配件', {hint: '逐项列明镜头、电池、充电器等。', maxLength: 500})}
                            </>}
                            {activeStep === 2 && <>
                                <div className="publish-step-heading"><span>03 / 租金与档期</span><h2>把租赁安排妥当</h2><p>设好租金、押金和不可租日期，确认资料后交给平台审核。</p></div>
                                <div className="publish-form-section"><h3>租金与押金</h3><div className="form-grid">{field('dailyRent', '每日租金（元）', {numeric: true, hint: '连续24小时的租金。'})}{field('weeklyRent', '每周租金（元，选填）', {numeric: true, hint: form.weeklyPricingMode === 'fullWeeks' ? '每满7天按周租，剩余天数按日租。' : '自动采用日租与周租的更低组合，实际租期不变。'})}<Field label="押金方式" error={errors.depositMode}><select value={form.depositMode} onChange={event => updateField('depositMode', event.target.value)}><option value="">请选择</option><option value="free">免押金</option><option value="custom">自行设置金额</option></select></Field>{form.depositMode === 'custom' && field('depositAmount', '可退押金（元）', {numeric: true, hint: '最高不超过一天租金；押金不计佣金。'})}</div><p className="field-hint">订单租金不超过100元，双方各收10%；超过100元，双方各收5%。</p></div>
                                <div className="publish-form-section"><h3>出租档期</h3><div className="toolbar blocked-date-toolbar"><Field label="暂不出租的日期"><input type="date" value={blockedDate} onChange={event => setBlockedDate(event.target.value)}/></Field><Button secondary type="button" onClick={addBlockedDate}>添加日期<SketchIcon name="plus" size={16}/></Button></div>{unavailable.length ? <ul className="rows">{unavailable.map((period, index) => <li className="row" key={`${period.startAt}:${index}`}><span>{isoDate(period.startAt)}{period.endAt - period.startAt > 86400000 ? ` 至 ${isoDate(period.endAt - 1)}` : ''}</span><Button secondary type="button" onClick={() => setUnavailable(current => current.filter((_, currentIndex) => currentIndex !== index))}>移除</Button></li>)}</ul> : <p className="field-hint">尚未设置不可租日期。</p>}</div>
                                <div className="publish-confirmation"><label className="inline-checkbox"><input type="checkbox" checked={ownership} onChange={event => setOwnership(event.target.checked)}/><span>我拥有设备或已取得出租授权，资料真实，同意平台审核和交接规则。</span></label>{errors.ownership && <p className="field-error" role="alert">{errors.ownership}</p>}<p>提交审核前需要补齐独立封面与至少一张实拍。审核通过后才会上架。</p></div>
                            </>}
                        </div>
                        <ErrorNote message={error}/>
                        <div className="publish-footer"><button className="account-text-link draft-action" type="button" disabled={busy || uploading} onClick={() => save(false)}>{busy ? '正在保存…' : '保存草稿'}</button><div>{activeStep > 0 && <button className="account-text-link previous-step" type="button" disabled={busy || uploading} onClick={() => openStep(activeStep - 1)}>上一步</button>}{activeStep < 2 ? <Button type="button" disabled={busy || uploading} onClick={() => openStep(activeStep + 1)}>下一步<SketchIcon name="arrow" size={20}/></Button> : <Button type="submit" disabled={busy || uploading}>{uploading ? '照片上传中…' : busy ? '正在保存…' : '提交审核'}<SketchIcon name="arrow" size={20}/></Button>}</div></div>
                    </fieldset>
                </form>
            </div>
        </div>
    </section>;
}

export function MyItemsPage()
{
    const {session} = usePlatform();
    if (!session.user || session.user.verificationStatus !== 'approved') return <AccessPanel title="把闲置安排好。"/>;
    return <MyItemsList key={session.user.id}/>;
}

function MyItemsList()
{
    const {session, navigate, notify} = usePlatform();
    const resource = useResource('listMyItems');
    const [busyId, setBusyId] = useState('');
    const [error, setError] = useState('');
    async function changeStatus(item: Entity, status: string)
    {
        if (busyId) return;
        setBusyId(item.id);
        setError('');
        try
        {
            await call('setItemStatus', {itemId: item.id, status});
            notify(status === 'paused' ? '设备已暂停出租' : status === 'pending' ? '已提交上架审核' : '已恢复出租');
            resource.reload();
        }
        catch (reason)
        {
            setError(failureMessage(reason));
        }
        finally
        {
            setBusyId('');
        }
    }
    const items = resource.data?.items || [];
    return <section className="page-shell account-pages account-inventory"><PageHeading eyebrow="我的设备" title="把闲置安排好。" description="照片、租金、档期与审核进度。"><Button onClick={() => navigate('/publish')}>发布设备</Button></PageHeading><ResourceState {...resource}/><ErrorNote message={error}/>{!resource.loading && !resource.error && (items.length ? <div className="item-management-list">{items.map((item: Entity) =>
    {
        const photos = (item.images || []).filter(isEquipmentPhoto);
        const coverReady = isEquipmentPhoto(item.coverImage);
        const complete = coverReady && photos.length > 0;
        const image = coverReady ? item.coverImage : photos[0];
        return <article className="panel" key={item.id}><div className="row"><span className="status">{itemStatuses[item.status] || item.status}</span>{!complete && <span className="status">照片资料待补齐</span>}</div><div className="two-columns"><div className="managed-photo">{image ? <img src={image} alt={item.title}/> : <div className="upload-zone"><SketchIcon name="camera" size={50}/><p>设备实拍待补充</p></div>}</div><div><h2>{item.title}</h2><p>{item.model || item.category}</p><p className="managed-price">¥{money(item.dailyRentCents)} <small>/ 天</small></p>{item.weeklyRentCents != null && <p>周租 ¥{money(item.weeklyRentCents)} / 7天</p>}<p>{Number.isSafeInteger(item.depositCents) ? item.depositCents ? `可退押金 ¥${money(item.depositCents)}` : '免押金' : '押金待设置'}</p></div></div>{!complete && <p className="callout">{!coverReady && !photos.length ? '请补充封面图和设备实拍照片。' : !coverReady ? '请补充独立封面图，可从实拍中明确设定。' : '请补充至少一张设备实拍照片。'}</p>}{item.reviewReason && <p className="callout">审核意见：{item.reviewReason}</p>}<div className="toolbar"><Button secondary={complete} disabled={Boolean(busyId)} onClick={() => navigate(`/publish?itemId=${encodeURIComponent(item.id)}`)}>{complete ? '编辑资料与档期' : '补齐照片与封面'}</Button>{item.status === 'approved' && <Button secondary disabled={Boolean(busyId)} onClick={() => changeStatus(item, 'paused')}>暂停出租</Button>}{item.status === 'paused' && complete && <Button disabled={Boolean(busyId)} onClick={() => changeStatus(item, session.user?.ownerAdministrator ? 'approved' : 'pending')}>{busyId === item.id ? '正在更新…' : session.user?.ownerAdministrator ? '恢复出租' : '重新提交审核'}</Button>}</div></article>;
    })}</div> : <EmptyState title="还没有发布设备" description="上传一张封面和设备实拍，给闲置一个新去处。" action={<Button onClick={() => navigate('/publish')}>发布第一件设备</Button>}/>)}</section>;
}

export function AccountPage()
{
    const {session} = usePlatform();
    if (!session.user) return <AccessPanel title="账户与隐私" accountOnly/>;
    return <AccountSettings key={session.user.id}/>;
}

function AccountSettings()
{
    const {session, refreshSession, navigate, notify} = usePlatform();
    const user = session.user!;
    const [nickname, setNickname] = useState(user.nickname || '');
    const [avatars, setAvatars] = useState<string[]>(user.avatar ? [user.avatar] : []);
    const [uploading, setUploading] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const pending = useRef(false);
    async function runTask(task: () => Promise<void>)
    {
        if (busy || uploading || pending.current) return;
        pending.current = true;
        setBusy(true);
        setError('');
        try
        {
            await task();
        }
        catch (reason)
        {
            setError(failureMessage(reason));
        }
        finally
        {
            pending.current = false;
            setBusy(false);
        }
    }
    function save(event: FormEvent)
    {
        event.preventDefault();
        if (!nickname.trim()) return setError('请输入昵称。');
        runTask(async () =>
        {
            await call('updateProfile', {nickname: nickname.trim(), avatar: avatars[0] || ''});
            await refreshSession();
            notify('账户资料已保存');
        });
    }
    function exportData()
    {
        runTask(async () =>
        {
            const result = await call('exportMyData');
            const url = URL.createObjectURL(new Blob([JSON.stringify(result.data, null, 2)], {type: 'application/json;charset=utf-8'}));
            const link = document.createElement('a');
            link.href = url;
            link.download = '校园租赁_个人数据.json';
            link.click();
            URL.revokeObjectURL(url);
            notify('个人数据已导出到下载文件');
        });
    }
    function logout()
    {
        if (!window.confirm('退出后将恢复访客浏览，租金会隐藏。确认退出当前账户？')) return;
        runTask(async () =>
        {
            await setDemoRole('guest');
            await refreshSession();
            navigate('/my');
        });
    }
    function requestDeletion()
    {
        if (!window.confirm('申请后账户将停用。须先完成订单、退款与争议，必要的交易资料按适用要求保留。确认提交注销申请？')) return;
        runTask(async () =>
        {
            await call('requestDeletion');
            await setDemoRole('guest');
            await refreshSession();
            notify('注销申请已提交');
            navigate('/my');
        });
    }
    return <section className="page-shell account-pages account-settings"><PageHeading eyebrow="账户设置" title="账户与隐私" description="个人资料由你管理，联系方式仅用于身份核验与平台服务。"/><form className="panel" onSubmit={save}><fieldset disabled={busy || uploading}><h2 className="section-heading">个人资料</h2><PhotoPicker label="个人头像" allowRemove={false} files={avatars} max={1} uploading={uploading} disabled={busy || uploading} onUploading={setUploading} onChange={setAvatars} onError={setError}/><Field label="昵称"><input value={nickname} onChange={event => setNickname(event.target.value)} maxLength={24} required/></Field><dl className="rows"><div className="row"><dt>手机号</dt><dd>{user.phoneMasked || (session.demo ? '本地体验账号' : '尚未完成授权')}</dd></div><div className="row"><dt>校内身份</dt><dd>{identityLabel(user, session.demo)}</dd></div></dl><Button type="submit" disabled={busy || uploading}>{busy ? '正在保存…' : '保存资料'}</Button></fieldset></form><ErrorNote message={error}/><div className="panel rows"><h2 className="section-heading">资料与隐私</h2><Button secondary disabled={busy || uploading} onClick={exportData}>导出我的个人数据</Button><Button secondary disabled={busy || uploading} onClick={logout}>退出当前账户</Button><Button secondary className="destructive" disabled={busy || uploading} onClick={requestDeletion}>申请注销账户</Button></div></section>;
}
