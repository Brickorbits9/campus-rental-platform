'use client';

import {useEffect, useRef, useState, type FormEvent} from 'react';
import {usePathname, useSearchParams} from 'next/navigation';
import {call, dateLabel, money, uploadFile, type Entity} from '../../lib/rental/client';
import {usePlatform, useResource} from '../../lib/rental/context';
import {Button, EmptyState, PageHeading, ResourceState} from './Ui';
import {SketchIcon} from './Sketch';
import './service.css';

const orderStatus: Record<string, string> =
{
    pendingOwner: '待出租人确认',
    pendingPayment: '待付款',
    pendingDropoff: '待出租人交付',
    pendingPickup: '待领取',
    renting: '租赁中',
    pendingInspection: '待归还验收',
    pendingResolution: '验收与资金处理中',
    completed: '已完成',
    cancelled: '已取消',
    rejected: '申请未通过'
};

const fundStatus: Record<string, string> =
{
    unpaid: '未支付',
    pending: '待处理',
    notEligible: '尚未进入结算',
    partiallyRefunded: '已部分退款',
    paid: '已支付',
    succeeded: '已完成',
    processing: '处理中',
    pendingRefund: '待退款',
    refunding: '退款处理中',
    refunded: '已退款',
    partial: '部分处理中',
    disputed: '争议处理中',
    notRequired: '无需处理',
    pendingEligibility: '等待验收',
    pendingSettlement: '待结算',
    settled: '已结算',
    failed: '处理失败',
    awaiting: '等待处理'
};

const eventLabels: Record<string, string> =
{
    created: '租赁申请已提交',
    accepted: '出租人已确认档期',
    rejected: '出租人未接受申请',
    cancelled: '订单已取消',
    expired: '订单超时关闭',
    paymentConfirmed: '付款已确认',
    latePaymentRefundRequired: '关闭后到账，进入退款核对',
    ownerDrop: '出租人已向平台交付',
    borrowerPickup: '承租人已领取',
    borrowerReturn: '承租人已归还',
    ownerCollect: '出租人已取回',
    returnInspected: '平台已完成归还验收',
    inspectionConfirmed: '出租人确认验收无异议',
    disputeReviewed: '平台已复核争议金额',
    extensionRequested: '承租人申请续租',
    extensionAccepted: '出租人同意续租',
    extensionRejected: '出租人未接受续租',
    extensionPaid: '续租付款已确认',
    lateExtensionRefundRequired: '逾期续租到账，进入退款核对',
    depositRefund: '押金退款记录已更新',
    rentRefund: '租金退款记录已更新',
    settlement: '出租人结算记录已更新'
};

const ticketStatus: Record<string, string> = {open: '等待平台回复', processing: '平台处理中', closed: '已关闭'};
const extensionStatus: Record<string, string> = {pendingOwner: '待出租人确认', pendingPayment: '待补付', paid: '续租已生效', rejected: '续租未通过'};
const couponStatus: Record<string, string> = {available: '已领取', reserved: '订单占用中', used: '已使用'};
const purposeLabels: Record<string, string> = {ownerDrop: '出租人交付', borrowerPickup: '承租人领取', borrowerReturn: '承租人归还', ownerCollect: '出租人取回'};
const ticketTypes = ['租赁咨询', '交接安排', '退款与结算', '损坏与争议', '其他问题'];

function amount(value?: number | null)
{
    return Number.isSafeInteger(value) ? `¥${money(value)}` : '费用待核对';
}

function errorMessage(reason: unknown)
{
    return reason instanceof Error ? reason.message : '操作暂未完成，请重试。';
}

function isBrowserImage(value: unknown): value is string
{
    return typeof value === 'string' && (/^\/(?!\/)/.test(value) || /^https:\/\//i.test(value)) && !/placeholder|\/assets\/products\//i.test(value);
}

function routeId(path: string)
{
    try
    {
        return decodeURIComponent(path.split('/').filter(Boolean).at(-1) || '');
    }
    catch
    {
        return '';
    }
}

function usePrivateResource(action: string, payload: Entity = {})
{
    const {session} = usePlatform();
    const resource = useResource(action, payload);
    const identity = `${session.user?.id || ''}:${session.role}`;
    const previousIdentity = useRef(identity);
    useEffect(() =>
    {
        if (previousIdentity.current !== identity)
        {
            previousIdentity.current = identity;
            resource.reload();
        }
    }, [identity, resource.reload]);
    return resource;
}

function LoginPrompt({description = '登录后，可以查看属于你的记录。'}: {description?: string})
{
    const {navigate} = usePlatform();
    return <EmptyState title="先登录，再接着看" description={description} action={<Button onClick={() => navigate('/login')}>去登录</Button>}/>;
}

function EquipmentImage({src, title}: {src?: string; title: string})
{
    return isBrowserImage(src) ? <img className="order-equipment-image" src={src} alt={title}/> : <div className="order-equipment-image photo-placeholder"><SketchIcon name="camera" size={32}/><span>实拍待补充</span></div>;
}

function Attachments({files, onRemove, disabled = false}: {files: string[]; onRemove?: (index: number) => void; disabled?: boolean})
{
    return <div className="photo-grid">{files.map((file, index) => <div className="photo-preview" key={`${file}-${index}`}>{isBrowserImage(file) ? <a href={file} target="_blank" rel="noreferrer" aria-label={`查看附件${index + 1}`}><img src={file} alt={`附件${index + 1}`}/></a> : <span className="attachment-reference">附件 {index + 1} · 已保存</span>}{onRemove && <button className="photo-remove" type="button" disabled={disabled} onClick={() => onRemove(index)} aria-label={`移除附件${index + 1}`}><SketchIcon name="close" size={18}/></button>}</div>)}</div>;
}

function EvidenceUpload({files, onChange, disabled = false, onBusyChange}: {files: string[]; onChange: (files: string[]) => void; disabled?: boolean; onBusyChange: (busy: boolean) => void})
{
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState('');
    async function addEvidence(selected: FileList | null)
    {
        if (!selected || disabled || uploading) return;
        const next = [...files];
        const chosen = Array.from(selected);
        if (chosen.length > 6 - next.length)
        {
            setError(`还能添加${6 - next.length}张凭据，请重新选择。`);
            return;
        }
        setError('');
        setUploading(true);
        onBusyChange(true);
        try
        {
            for (const file of chosen)
            {
                if (!file.type.startsWith('image/')) throw new Error('请上传图片格式的凭据。');
                const fileId = await uploadFile(file, 'evidence');
                next.push(fileId);
                onChange([...next]);
            }
        }
        catch (reason)
        {
            setError(`${errorMessage(reason)} 已上传的凭据会保留，可重新选择失败的图片。`);
        }
        finally
        {
            setUploading(false);
            onBusyChange(false);
        }
    }
    return <div className="field-group"><span className="field-label">相关凭据（选填）</span><Attachments files={files} disabled={disabled || uploading} onRemove={index => onChange(files.filter((_, fileIndex) => fileIndex !== index))}/>{files.length < 6 && <label className="upload-zone"><SketchIcon name="plus" size={24}/><span>{uploading ? '正在上传…' : '添加凭据照片'}</span><input type="file" accept="image/*" multiple disabled={disabled || uploading} aria-label="上传工单凭据" onChange={event => {const selected = event.currentTarget.files; void addEvidence(selected); event.currentTarget.value = '';}}/></label>}<p className="help">最多6张照片，请遮挡与本次问题无关的个人信息。</p>{error && <p className="field-error" role="alert">{error}</p>}</div>;
}

function PricingDescription({quote}: {quote: Entity})
{
    const pricing = quote.pricingBreakdown;
    if (!pricing) return quote.dailyRentCents !== undefined && quote.days ? <p className="help">日租 {amount(quote.dailyRentCents)} × {quote.days}天</p> : null;
    const parts = [];
    if (pricing.weeklyUnits > 0) parts.push(`周租 ${amount(pricing.weeklyRentCents)} × ${pricing.weeklyUnits}周`);
    if (pricing.dailyUnits > 0) parts.push(`日租 ${amount(pricing.dailyRentCents)} × ${pricing.dailyUnits}天`);
    return <p className="help">{parts.join(' + ')}{pricing.weeklyUnits * 7 + pricing.dailyUnits > pricing.days ? `（实际租期${pricing.days}天）` : ''}</p>;
}

type ConfirmationData = {title: string; description: string; label: string; agreement?: string; onConfirm: () => Promise<void>};

function Confirmation({action, onClose, busy}: {action: ConfirmationData; onClose: () => void; busy: boolean})
{
    const dialog = useRef<HTMLDialogElement>(null);
    const [agreed, setAgreed] = useState(false);
    useEffect(() =>
    {
        const element = dialog.current;
        element?.showModal();
        return () => element?.close();
    }, []);
    function confirm(event: FormEvent)
    {
        event.preventDefault();
        if (!busy && (!action.agreement || agreed)) void action.onConfirm();
    }
    return <dialog ref={dialog} className="svc-action-dialog" aria-labelledby="service-action-title" onCancel={event => {event.preventDefault(); if (!busy) onClose();}}><form onSubmit={confirm}><h2 id="service-action-title">{action.title}</h2><p>{action.description}</p>{action.agreement && <label className="check-line"><input type="checkbox" required checked={agreed} onChange={event => setAgreed(event.target.checked)}/><span>{action.agreement}</span></label>}<div className="toolbar dialog-actions"><Button secondary type="button" disabled={busy} onClick={onClose}>再想想</Button><Button type="submit" disabled={busy || Boolean(action.agreement && !agreed)}>{busy ? '正在处理…' : action.label}</Button></div></form></dialog>;
}

export function OrdersPage()
{
    const {session, navigate} = usePlatform();
    const search = useSearchParams();
    const role = search.get('role') === 'owner' ? 'owner' : 'borrower';
    const [status, setStatus] = useState('all');
    const resource = usePrivateResource('listOrders', {role, status});
    const filters = [['all', '全部'], ['pendingOwner', '待确认'], ['pendingPayment', '待付款'], ['renting', '租赁中'], ['completed', '已完成'], ['cancelled', '已取消']];
    const orders: Entity[] = resource.data?.orders || [];
    return <section className="svc-page svc-orders">
        <PageHeading eyebrow="我的租赁" title="租赁订单" description="租入与租出，按约定安排。"/>
        <div className="svc-list-controls">
            <nav className="svc-tabs svc-role-tabs" aria-label="选择订单类型">
                {[['borrower', '我租入的'], ['owner', '我租出的']].map(([value, label]) => <button key={value} aria-current={role === value ? 'page' : undefined} onClick={() => navigate('/orders?role=' + value)}>{label}</button>)}
            </nav>
            {session.user && <div className="svc-tabs svc-filter-tabs" aria-label="筛选订单状态">{filters.map(([value, label]) => <button key={value} aria-pressed={status === value} onClick={() => setStatus(value)}>{label}</button>)}</div>}
        </div>
        {!session.user ? <LoginPrompt/> : <>
            <ResourceState {...resource}/>
            {!resource.loading && !resource.error && (orders.length ? <div className="svc-order-list">
                <div className="svc-list-labels" aria-hidden="true"><span>设备与状态</span><span>约定取还</span><span>订单金额</span><span/></div>
                {orders.map(order => <button className="svc-order-row" key={order.id} onClick={() => navigate('/orders/' + encodeURIComponent(order.id))}>
                    <span className="svc-order-device"><EquipmentImage src={order.itemImage} title={order.itemTitle}/><span className="svc-order-copy"><span className="svc-state">{orderStatus[order.status] || order.status}</span><strong>{order.itemTitle}</strong><span className="svc-record-id">{order.id}</span></span></span>
                    <span className="svc-order-period"><span><span className="svc-caption">领取</span>{dateLabel(order.startAt)}</span><span><span className="svc-caption">归还</span>{dateLabel(order.endAt)}</span></span>
                    <span className="svc-order-price"><span className="svc-caption">{role === 'owner' ? '预计实收租金' : '订单应付'}</span><strong>{amount(role === 'owner' ? order.quote?.ownerReceivableCents : order.quote?.payableCents)}</strong></span>
                    <span className="svc-row-arrow"><SketchIcon name="arrow" size={24}/><span className="svc-mobile-label">查看订单</span></span>
                </button>)}
            </div> : <EmptyState title="尚无相关订单" description="符合当前条件的租赁订单，会保存在这里。" action={<Button secondary onClick={() => navigate('/rentals')}>看看校内好物 <SketchIcon name="arrow" size={20}/></Button>}/>)}
        </>}
    </section>;
}

export function OrderDetailPage()
{
    const {session, navigate, guard, notify} = usePlatform();
    const orderId = routeId(usePathname());
    const resource = usePrivateResource('getOrder', {orderId});
    const [busy, setBusy] = useState(false);
    const [actionError, setActionError] = useState('');
    const [confirmation, setConfirmation] = useState<ConfirmationData | null>(null);
    const [credential, setCredential] = useState<Entity | null>(null);
    const [extensionOpen, setExtensionOpen] = useState(false);
    const [extensionDate, setExtensionDate] = useState('');
    const [extensionTime, setExtensionTime] = useState('18:00');
    const [extensionAgreed, setExtensionAgreed] = useState(false);
    const order: Entity | undefined = resource.data?.order;
    const actions: string[] = resource.data?.actions || [];
    const can = (...values: string[]) => values.some(value => actions.includes(value));
    const isOwner = Boolean(order && session.user?.id === order.ownerId);
    const quote = order?.quote || {};
    async function perform(action: string, payload: Entity, message: string)
    {
        if (busy || !guard()) return;
        setBusy(true);
        setActionError('');
        try
        {
            const result = await call(action, {orderId, ...payload});
            setConfirmation(null);
            resource.reload();
            notify(message);
            return result;
        }
        catch (reason)
        {
            setActionError(errorMessage(reason));
        }
        finally
        {
            setBusy(false);
        }
    }
    function acceptOrder(accept: boolean)
    {
        setConfirmation({title: accept ? '确认接下这笔租赁' : '暂时无法提供设备', description: accept ? '请核对档期、租期和费用。接单后，承租人才能进入付款步骤。' : '拒绝后申请将关闭，承租人不会被收款。', label: accept ? '同意并接单' : '确认拒绝', agreement: accept ? '我已核对租期、费用，并同意该订单租赁合同。' : undefined, onConfirm: async () => {await perform('acceptOrder', {accept, agreementAccepted: accept, reason: accept ? '' : '出租人暂时无法提供设备'}, accept ? '档期已确认' : '申请已拒绝');}});
    }
    function cancelOrder()
    {
        if (order?.paymentStatus && order.paymentStatus !== 'unpaid')
        {
            navigate(`/support?orderId=${encodeURIComponent(orderId)}`);
            return;
        }
        setConfirmation({title: '确认取消这笔申请', description: '取消后将释放当前申请的档期。付款后的取消及退款，请通过平台核对办理。', label: '确认取消', onConfirm: async () => {await perform('cancelOrder', {reason: '用户取消'}, '订单已取消');}});
    }
    async function getCredential(purpose: string)
    {
        const result = await perform('getCredential', {purpose}, '取还凭证已生成');
        if (result?.credential) setCredential(result.credential);
    }
    async function requestExtension(event: FormEvent)
    {
        event.preventDefault();
        if (!extensionAgreed || !extensionDate) return;
        const endAt = new Date(`${extensionDate}T${extensionTime}:00+08:00`).getTime();
        if (!Number.isFinite(endAt)) return setActionError('请选择完整的续租归还日期与时间。');
        const result = await perform('requestExtension', {endAt, agreementAccepted: true}, '续租申请已提交，等待出租人确认');
        if (result)
        {
            setExtensionOpen(false);
            setExtensionAgreed(false);
        }
    }
    const nextSteps: Record<string, string> =
    {
        pendingOwner: isOwner ? '核对档期、租期和费用后，再决定是否接单。' : '等待出租人确认档期，确认前不付款。',
        pendingPayment: isOwner ? '档期已确认，等待承租人付款。' : '档期已确认，付款时限和实际结果以订单记录为准。',
        pendingDropoff: isOwner ? '按平台安排交付设备，共同核验设备与配件。' : '等待出租人向平台交付，验机后通知领取。',
        pendingPickup: isOwner ? '设备已交付平台，等待承租人按预约领取。' : '按预约时间领取设备，并出示对应凭证。',
        renting: '按约定时间归还，续租需先申请确认。',
        pendingInspection: '设备已归还，等待平台核对验机记录。',
        pendingResolution: '请核对验收和资金处理记录，存在异议时可向平台提交工单。',
        completed: isOwner && ['platformAfterReturn', 'platformAfterInspection'].includes(order?.custodyStatus) ? '订单已完成，设备仍在平台，请按安排取回。押金和结算进度分别记录。' : '订单已完成，支付、押金与出租人结算进度分别记录。',
        cancelled: '订单已取消，退款发起与到账结果分别记录。',
        rejected: '出租人未接受本次申请，可查看记录或继续浏览其他设备。'
    };
    const purposes: string[] = [];
    if (isOwner && order?.status === 'pendingDropoff') purposes.push('ownerDrop');
    if (!isOwner && order?.borrowerId === session.user?.id && order?.status === 'pendingPickup') purposes.push('borrowerPickup');
    if (!isOwner && order?.borrowerId === session.user?.id && order?.status === 'renting') purposes.push('borrowerReturn');
    if (isOwner && (['platformAfterReturn', 'platformAfterInspection'].includes(order?.custodyStatus) || can('ownerCollect'))) purposes.push('ownerCollect');
    return <section className="svc-page svc-order-detail">
        <button className="svc-back" onClick={() => navigate('/orders')}><SketchIcon name="back" size={20}/>全部订单</button>
        <PageHeading eyebrow="订单详情" title={order ? orderStatus[order.status] || order.status : '订单详情'} description={order ? nextSteps[order.status] || '履约和资金进度分别记录。' : '设备、约定时间与履约记录。'}/>
        {!session.user ? <LoginPrompt/> : <>
            <ResourceState {...resource}/>
            {!resource.loading && !resource.error && !order && <EmptyState title="没有找到这笔订单" description="请从自己的订单列表重新进入。" action={<Button onClick={() => navigate('/orders')}>返回订单列表</Button>}/>}
            {actionError && <p className="field-error" role="alert">{actionError}</p>}
            {order && !resource.loading && !resource.error && <>
                <div className="svc-order-overview">
                    <div className="svc-order-main">
                        <section className="svc-section svc-order-summary">
                            <div className="svc-summary-device"><EquipmentImage src={order.itemImage} title={order.itemTitle}/><div><p className="svc-caption">{isOwner ? '租出订单' : '租入订单'}</p><h2>{order.itemTitle}</h2><p className="svc-record-id">订单编号 {order.id}</p></div></div>
                            <div className="svc-time-grid"><div><span className="svc-caption">约定领取</span><strong>{dateLabel(order.startAt)}</strong></div><div><span className="svc-caption">约定归还</span><strong>{dateLabel(order.endAt)}</strong></div></div>
                            <p className="help">交接地点与安排以平台通知为准，双方无需直接联系。</p>
                            {order.ownerConfirmDeadline && order.status === 'pendingOwner' && <p className="help">出租人确认时限：{dateLabel(order.ownerConfirmDeadline)}</p>}
                            {order.paymentDeadline && order.status === 'pendingPayment' && <p className="help">付款时限：{dateLabel(order.paymentDeadline)}</p>}
                        </section>
                        <section className="svc-section svc-current-actions">
                            <h2>当前操作</h2>
                            <div className="toolbar">
                                {can('accept', 'acceptOrder') && <><Button disabled={busy} onClick={() => acceptOrder(true)}>确认档期并接单</Button><Button secondary disabled={busy} onClick={() => acceptOrder(false)}>暂时无法提供</Button></>}
                                {can('pay', 'payOrder') && <Button disabled>付款通道待接入 · {amount(quote.payableCents)}</Button>}
                                {can('confirmInspection') && <Button disabled>验收确认待正式环境开通</Button>}
                                {can('extend', 'requestExtension') && <Button secondary disabled={busy} onClick={() => setExtensionOpen(value => !value)}>申请续租</Button>}
                                {can('cancel', 'cancelOrder') && <Button secondary disabled={busy} onClick={cancelOrder}>{order.paymentStatus && order.paymentStatus !== 'unpaid' ? '联系平台取消与退款' : '取消申请'}</Button>}
                                <Button secondary onClick={() => navigate('/support?orderId=' + encodeURIComponent(orderId))}>联系平台</Button>
                            </div>
                            {can('pay', 'payOrder', 'payExtension', 'confirmInspection') && <p className="svc-note">网站端尚未接入正式支付、退款与结算通道，请通过平台核验后办理。</p>}
                        </section>
                        {purposes.length > 0 && <section className="svc-section">
                            <h2>取还凭证</h2><p>到达交接点后出示对应凭证，由平台人员核验。凭证仅限本人单次使用。</p>
                            {session.demo && <p className="svc-note">当前为本地演示，生成的凭证不能用于真实交接。</p>}
                            <div className="toolbar">{purposes.map(purpose => <Button secondary key={purpose} disabled={busy} onClick={() => getCredential(purpose)}>生成{purposeLabels[purpose]}凭证</Button>)}</div>
                            {credential && <div className="svc-credential"><p className="svc-caption">{purposeLabels[credential.purpose]}</p><p className="credential-code">{credential.code}</p><p className="help">有效至 {dateLabel(credential.expiresAt)}</p><Button secondary onClick={async () => {try {await navigator.clipboard.writeText(credential.code); notify('凭证已复制');} catch {notify('可选中凭证文字手动复制。');}}}>复制凭证</Button></div>}
                        </section>}
                    </div>
                    <aside className="svc-order-aside" aria-label="订单费用与资金">
                        <section className="svc-receipt">
                            <div className="svc-section-title"><SketchIcon name="note" size={24}/><h2>费用明细</h2></div>
                            <dl className="svc-fees">
                                <div><dt>租金{quote.days ? ' · ' + quote.days + '天' : ''}</dt><dd>{amount(quote.rentCents)}</dd></div>
                                <div><dt>{isOwner ? '出租人佣金' : '承租人服务费'}{Number.isFinite(quote.feeBps) ? ' · ' + quote.feeBps / 100 + '%' : ''}</dt><dd>{isOwner ? '− ' : '+ '}{amount(isOwner ? quote.ownerFeeCents : quote.borrowerFeeCents)}</dd></div>
                                <div><dt>可退押金</dt><dd>{amount(quote.depositCents)}</dd></div>
                                <div className="svc-fee-total"><dt>{isOwner ? '预计实收租金' : '订单应付'}</dt><dd>{amount(isOwner ? quote.ownerReceivableCents : quote.payableCents)}</dd></div>
                            </dl><PricingDescription quote={quote}/>
                        </section>
                        <section className="svc-section svc-funds"><h2>资金进度</h2>
                            <dl className="svc-fees"><div><dt>支付</dt><dd>{fundStatus[order.paymentStatus] || order.paymentStatus || '未支付'}</dd></div><div><dt>押金</dt><dd>{fundStatus[order.depositStatus] || order.depositStatus || '等待处理'}</dd></div><div><dt>出租人结算</dt><dd>{fundStatus[order.settlementStatus] || order.settlementStatus || '等待处理'}</dd></div></dl>
                            <p className="help">发起退款不代表已到账，资金状态以实际渠道结果为准。</p>
                        </section>
                    </aside>
                </div>
                <div className="svc-record-content">
                    {order.extension && <section className="svc-section"><div className="svc-section-heading"><h2>续租申请</h2><span className="svc-state">{extensionStatus[order.extension.status] || order.extension.status}</span></div><dl className="svc-fees"><div><dt>续租至</dt><dd>{dateLabel(order.extension.endAt)}</dd></div><div><dt>新增应付</dt><dd>{amount(order.extension.quote?.payableCents)}</dd></div></dl>{can('respondExtension') && <div className="toolbar"><Button disabled={busy} onClick={() => perform('respondExtension', {accept: true}, '续租处理结果已更新')}>同意续租</Button><Button secondary disabled={busy} onClick={() => perform('respondExtension', {accept: false}, '续租处理结果已更新')}>拒绝续租</Button></div>}{can('payExtension') && <Button disabled>续租补付通道待接入</Button>}</section>}
                    {extensionOpen && <form className="svc-section svc-extension-form" onSubmit={requestExtension}><h2>续租到什么时候</h2><p className="help">至少提前12小时提出，新增租金单独分档，确认档期并补付后才生效。</p><div className="form-grid"><label className="field-group"><span className="field-label">归还日期</span><input type="date" required value={extensionDate} onChange={event => setExtensionDate(event.target.value)}/></label><label className="field-group"><span className="field-label">归还时间</span><input type="time" required min="18:00" max="19:45" step={900} value={extensionTime} onChange={event => setExtensionTime(event.target.value)}/></label></div><label className="check-line"><input type="checkbox" required checked={extensionAgreed} onChange={event => setExtensionAgreed(event.target.checked)}/><span>我同意新增租期和续租收费规则。</span></label><Button disabled={busy} type="submit">{busy ? '正在提交…' : '提交续租申请'}</Button></form>}
                    {order.inspectionAt && <section className="svc-section"><div className="svc-section-heading"><h2>归还验收记录</h2><span className="svc-state">{order.inspectionResult === 'passed' ? '验收通过' : '存在争议'}</span></div><p className="help">{dateLabel(order.inspectionAt)}</p><p className="preserve-lines">{order.inspectionNotes}</p><Attachments files={order.inspectionProofFiles || []}/></section>}
                    {Array.isArray(order.events) && order.events.length > 0 && <section className="svc-section"><h2>订单记录</h2><ol className="svc-timeline">{order.events.map((event: Entity, index: number) => <li key={event.id || event.type + '-' + index}><strong>{event.label || event.message || eventLabels[event.type] || '订单记录已更新'}</strong><time>{dateLabel(event.at || event.createdAt)}</time></li>)}</ol></section>}
                    <Button secondary className="svc-text-action" onClick={() => navigate('/rules?type=rental')}>查看租赁与收费规则 <SketchIcon name="arrow" size={20}/></Button>
                </div>
            </>}
        </>}
        {confirmation && <Confirmation action={confirmation} onClose={() => setConfirmation(null)} busy={busy}/>}
    </section>;
}

export function MessagesPage()
{
    const {session, navigate, notify} = usePlatform();
    const resource = usePrivateResource('listMessages');
    const [busyId, setBusyId] = useState('');
    const [selected, setSelected] = useState<Entity | null>(null);
    const messages: Entity[] = resource.data?.messages || [];
    async function openMessage(message: Entity)
    {
        if (busyId) return;
        setBusyId(message.id);
        try
        {
            await call('markMessageRead', {messageId: message.id});
            resource.reload();
            if (message.orderId) navigate(`/orders/${encodeURIComponent(message.orderId)}`);
            else setSelected(message);
        }
        catch (reason)
        {
            notify(errorMessage(reason));
        }
        finally
        {
            setBusyId('');
        }
    }
    return <section className="svc-page svc-messages">
        <PageHeading eyebrow="平台通知" title="查看最新进展" description="领取、归还、审核与退款进度，按实际发生的时间保留。"/>
        {!session.user ? <LoginPrompt/> : <>
            <ResourceState {...resource}/>
            {!resource.loading && !resource.error && (messages.length ? <div className="svc-inbox">
                {messages.map(message => <button className={'svc-inbox-row ' + (!message.read && !message.readAt ? 'is-unread' : '')} key={message.id} disabled={Boolean(busyId)} onClick={() => openMessage(message)}>
                    <span className="svc-inbox-icon"><SketchIcon name="bell" size={26}/></span>
                    <span className="svc-inbox-copy"><strong>{message.title || message.content || '平台通知'}</strong>{message.title && message.title !== (message.content || message.message) && <span>{message.content || message.message}</span>}{!message.read && !message.readAt && <span className="svc-unread">未读</span>}</span>
                    <time>{dateLabel(message.createdAt || message.at)}</time>
                    <SketchIcon name="arrow" size={22}/>
                </button>)}
            </div> : <EmptyState title="还没有新通知" description="有实际的租赁或服务进展时，会在这里告诉你。"/>)}
            {selected && <section className="svc-message-detail" aria-label="通知详情"><div className="svc-section-heading"><h2>{selected.title || '平台通知'}</h2><Button secondary className="svc-text-action" onClick={() => setSelected(null)}>收起 <SketchIcon name="close" size={18}/></Button></div><time className="help">{dateLabel(selected.createdAt || selected.at)}</time><p className="preserve-lines">{selected.content || selected.message}</p></section>}
        </>}
    </section>;
}

export function TicketsPage()
{
    const {session, navigate, notify} = usePlatform();
    const search = useSearchParams();
    const orderId = search.get('orderId') || '';
    const resource = usePrivateResource('listTickets');
    const [type, setType] = useState(ticketTypes[0]);
    const [content, setContent] = useState('');
    const [files, setFiles] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState('');
    const tickets: Entity[] = resource.data?.tickets || [];
    async function submit(event: FormEvent)
    {
        event.preventDefault();
        if (busy || uploading) return;
        if (!content.trim()) return setError('请填写需要平台协助的事项。');
        setBusy(true);
        setError('');
        try
        {
            const result = await call('createTicket', {orderId, type, content: content.trim(), files});
            setContent('');
            setFiles([]);
            notify('工单已提交给平台');
            navigate(`/tickets/${encodeURIComponent(result.ticket.id)}`);
        }
        catch (reason)
        {
            setError(errorMessage(reason));
        }
        finally
        {
            setBusy(false);
        }
    }
    return <section className="svc-page svc-support">
        <PageHeading eyebrow="平台服务" title="客服与申诉" description="把情况告诉我们，一起理清。工单仅由你和平台查看。"/>
        {!session.user ? <LoginPrompt description="登录后，可向平台说明情况并查看处理进度。"/> : <div className="svc-support-layout">
            <form className="svc-support-form" onSubmit={submit}>
                <div className="svc-section-heading"><h2>提交服务工单</h2><SketchIcon name="headphones" size={32}/></div>
                {orderId && <div className="svc-linked-record"><span>关联订单 {orderId}</span><button type="button" onClick={() => navigate('/orders/' + encodeURIComponent(orderId))}>查看订单 <SketchIcon name="arrow" size={18}/></button></div>}
                <label className="field-group"><span className="field-label">问题类型</span><select value={type} onChange={event => setType(event.target.value)} disabled={busy}>{ticketTypes.map(value => <option key={value}>{value}</option>)}</select></label>
                <label className="field-group"><span className="field-label">需要平台协助的事项</span><textarea value={content} maxLength={2000} rows={7} required disabled={busy} placeholder="请写明情况、发生时间及希望如何处理" onChange={event => {setContent(event.target.value); setError('');}}/></label>
                <EvidenceUpload files={files} onChange={setFiles} disabled={busy} onBusyChange={setUploading}/>
                {error && <p className="field-error" role="alert">{error}</p>}
                <div className="svc-form-footer"><p className="help">提交后，可在工单详情中继续补充情况。</p><Button type="submit" disabled={busy || uploading}>{uploading ? '凭据上传中…' : busy ? '正在提交…' : '提交给平台'}<SketchIcon name="arrow" size={20}/></Button></div>
            </form>
            <aside className="svc-ticket-list">
                <h2>我的工单</h2><p className="help">已提交的问题和处理进度。</p><ResourceState {...resource}/>
                {!resource.loading && !resource.error && (tickets.length ? <div>{tickets.map(ticket => <button className="svc-ticket-entry" key={ticket.id} onClick={() => navigate('/tickets/' + encodeURIComponent(ticket.id))}><span className="svc-section-heading"><strong>{ticket.type}</strong><span className="svc-state">{ticketStatus[ticket.status] || ticket.status}</span></span><span className="svc-ticket-summary">{ticket.messages?.at(-1)?.content || '查看完整工单'}</span><span className="svc-ticket-foot"><time>{dateLabel(ticket.updatedAt)}</time><SketchIcon name="arrow" size={20}/></span></button>)}</div> : <div className="svc-empty-inline"><SketchIcon name="note" size={38}/><h3>尚未提交工单</h3><p>你的问题与平台回复，会按时间保存在这里。</p></div>)}
            </aside>
        </div>}
    </section>;
}

export function TicketDetailPage()
{
    const {session, navigate, notify} = usePlatform();
    const ticketId = routeId(usePathname());
    const resource = usePrivateResource('getTicket', {ticketId});
    const [content, setContent] = useState('');
    const [files, setFiles] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState('');
    const [closeTicket, setCloseTicket] = useState(false);
    const [disputedAmount, setDisputedAmount] = useState('');
    const ticket: Entity | undefined = resource.data?.ticket;
    const roles: string[] = session.user?.roles || [];
    const canResolve = !session.demo && session.user?.ownerAdministrator === true && roles.some(role => ['admin', 'support', 'customerService'].includes(role));
    const canFinance = canResolve && roles.some(role => ['admin', 'finance'].includes(role));
    async function reply(event: FormEvent)
    {
        event.preventDefault();
        if (busy || uploading) return;
        if (!content.trim()) return setError('请填写回复内容。');
        if (canFinance && disputedAmount !== '' && !/^\d+(\.\d{1,2})?$/.test(disputedAmount)) return setError('争议金额最多保留两位小数。');
        setBusy(true);
        setError('');
        try
        {
            if (canResolve)
            {
                const payload: Entity = {ticketId, reply: content.trim(), resolution: closeTicket ? 'closed' : 'processing'};
                if (canFinance && ticket?.orderId && disputedAmount !== '') payload.disputedCents = Math.round(Number(disputedAmount) * 100);
                await call('adminResolveTicket', payload);
            }
            else await call('replyTicket', {ticketId, content: content.trim(), files});
            setContent('');
            setFiles([]);
            setDisputedAmount('');
            notify('回复已提交');
            resource.reload();
        }
        catch (reason)
        {
            setError(errorMessage(reason));
        }
        finally
        {
            setBusy(false);
        }
    }
    return <section className="svc-page svc-ticket-detail">
        <button className="svc-back" onClick={() => navigate('/support')}><SketchIcon name="back" size={20}/>客服与申诉</button>
        <PageHeading eyebrow="服务工单" title={ticket?.type || '工单详情'} description="补充情况、凭据与处理记录，保存在同一张工单里。"/>
        {!session.user ? <LoginPrompt/> : <>
            <ResourceState {...resource}/>
            {!resource.loading && !resource.error && !ticket && <EmptyState title="没有找到这张工单" action={<Button onClick={() => navigate('/support')}>返回客服与申诉</Button>}/>}
            {error && <p className="field-error" role="alert">{error}</p>}
            {ticket && !resource.loading && !resource.error && <>
                <div className="svc-record-meta"><span className="svc-state">{ticketStatus[ticket.status] || ticket.status}</span><span>工单 {ticket.id}</span>{ticket.orderId && <button onClick={() => navigate('/orders/' + encodeURIComponent(ticket.orderId))}>查看关联订单 <SketchIcon name="arrow" size={18}/></button>}</div>
                <div className="svc-conversation-layout">
                    <div className="svc-conversation" aria-label="工单沟通记录">
                        {(ticket.messages || []).map((message: Entity, index: number) => <article className={'svc-reply-entry ' + (message.sender === 'platform' ? 'is-platform' : '')} key={message.id || index}><div className="svc-section-heading svc-reply-meta"><strong>{message.sender === 'platform' ? '平台服务人员' : '申请人'}</strong><time>{dateLabel(message.at)}</time></div><p className="preserve-lines">{message.content}</p><Attachments files={message.files || []}/></article>)}
                    </div>
                    <form className="svc-reply-form" onSubmit={reply}>
                        <h2>{canResolve ? '平台处理意见' : '补充情况'}</h2>
                        {ticket.status === 'closed' && !canResolve && <p className="help">补充情况后，工单会重新进入等待平台回复状态。</p>}
                        <label className="field-group"><span className="field-label">回复内容</span><textarea rows={7} maxLength={2000} required disabled={busy} value={content} onChange={event => {setContent(event.target.value); setError('');}} placeholder="写下需要补充的情况"/></label>
                        {canResolve ? <>
                            {canFinance && ticket.orderId && <label className="field-group"><span className="field-label">复核后保留的争议押金（元，选填）</span><input inputMode="decimal" disabled={busy} value={disputedAmount} onChange={event => setDisputedAmount(event.target.value)} placeholder="留空保持原记录，填写0解除争议"/><span className="help">根据完整证据复核，不超过尚未退还的订单押金。</span></label>}
                            <label className="check-line"><input type="checkbox" disabled={busy} checked={closeTicket} onChange={event => setCloseTicket(event.target.checked)}/><span>完成处理并关闭工单</span></label>
                        </> : <EvidenceUpload files={files} onChange={setFiles} disabled={busy} onBusyChange={setUploading}/>}
                        <Button type="submit" disabled={busy || uploading}>{uploading ? '凭据上传中…' : busy ? '正在提交…' : '提交回复'}<SketchIcon name="arrow" size={20}/></Button>
                    </form>
                </div>
            </>}
        </>}
    </section>;
}

export function CouponsPage()
{
    const {session, guard, notify} = usePlatform();
    const resource = usePrivateResource('getCoupons');
    const [busy, setBusy] = useState('');
    const coupons: Entity[] = resource.data?.coupons || [];
    async function claim(couponId: string)
    {
        if (busy || !guard()) return;
        setBusy(couponId);
        try
        {
            await call('claimCoupon', {couponId});
            notify('优惠券已领取');
            resource.reload();
        }
        catch (reason)
        {
            notify(errorMessage(reason));
        }
        finally
        {
            setBusy('');
        }
    }
    return <section className="svc-page svc-coupons">
        <PageHeading eyebrow="账户服务" title="我的优惠券" description="领取条件、适用范围和有效期，以平台实际开放的活动为准。"/>
        {!session.user ? <LoginPrompt/> : session.user.verificationStatus !== 'approved' ? <EmptyState title="完成认证后查看优惠券" description="认证状态与优惠活动分别核验。" action={<Button onClick={guard}>查看认证进度</Button>}/> : <>
            <ResourceState {...resource}/>
            {!resource.loading && !resource.error && (!resource.data?.enabled ? <EmptyState title="优惠活动暂未开启" description="优惠券开放后，这里会显示真实的领取条件和有效期。"/> : coupons.length ? <div className="svc-coupon-list">{coupons.map(coupon => <section className="svc-coupon-row" key={coupon.id}><strong className="svc-coupon-value">{amount(coupon.amountCents)}</strong><div><h2>{coupon.title || coupon.name || '租赁优惠券'}</h2><p>订单租金满 {amount(coupon.minimumRentCents || coupon.minRentCents || 0)} 可用</p>{coupon.description && <p>{coupon.description}</p>}<p className="help">有效至 {dateLabel(coupon.expiresAt)}</p></div><div>{coupon.claim ? <span className="svc-state">{couponStatus[coupon.claim.status] || '已领取'}</span> : <Button disabled={Boolean(busy)} onClick={() => claim(coupon.id)}>{busy === coupon.id ? '正在领取…' : '领取优惠券'}</Button>}</div></section>)}</div> : <EmptyState title="暂时没有可领取的优惠券" description="新的有效活动开放后，会显示在这里。"/>)}
        </>}
    </section>;
}

export function RulesPage()
{
    const search = useSearchParams();
    const requestedType = search.get('type') || 'rental';
    const type = ['service', 'privacy'].includes(requestedType) ? requestedType : 'rental';
    const resource = useResource('getRules', {type});
    const content = resource.data?.content;
    const paragraphs = Array.isArray(content) ? content.map(String) : String(content || '').split(/\n{2,}/).filter(Boolean);
    return <section className="svc-page svc-rules">
        <PageHeading eyebrow="平台约定" title="规则与协议" description="租赁收费、平台服务与隐私保护，清楚写在这里。"/>
        <div className="svc-rules-layout">
            <aside className="svc-rules-nav"><p className="svc-caption">查阅内容</p><nav aria-label="协议类型">{[['rental', '租赁规则'], ['service', '服务协议'], ['privacy', '隐私保护']].map(([value, label]) => <a key={value} href={'/rules?type=' + value} aria-current={type === value ? 'page' : undefined}>{label}<SketchIcon name="arrow" size={18}/></a>)}</nav><p className="help">以页面标明的生效版本为准。</p></aside>
            <div><ResourceState {...resource}/>
                {resource.data && !resource.loading && !resource.error && <article className="svc-rules-content"><header><h2>{resource.data.title}</h2>{resource.data.version && <p className="help">生效版本 {resource.data.version}</p>}</header>{paragraphs.map((paragraph: string, index: number) => <p className="preserve-lines" key={index}>{paragraph}</p>)}</article>}
            </div>
        </div>
    </section>;
}

export function AdminPage()
{
    const resource = usePrivateResource('getAdminAccess');
    const sections = [['camera', '设备管理', '设备资料、封面实拍、出租状态和不可租档期。'], ['note', '认证与上架审核', '核对身份材料、设备资料及实际审核记录。'], ['bag', '订单与交接', '统一交接、验机记录和取还凭证核验。'], ['headphones', '服务工单', '根据真实情况与凭据处理咨询和申诉。'], ['note', '退款与结算', '分别核对押金、退款和出租人结算记录。'], ['calendar', '运营设置', '维护已有服务时段、平台公告与运营规则。']];
    return <section className="svc-page svc-admin">
        <PageHeading eyebrow="平台管理" title="负责人工作台" description="设备、审核、交接与资金处理，以真实授权和记录为依据。"/>
        <ResourceState {...resource}/>
        <section className="svc-access-note">
            <SketchIcon name="lock" size={44}/>
            <div><p className="svc-caption">当前授权状态</p><h2>负责人权限尚未开通</h2><p>{resource.data?.reason && !/微信小程序|云环境/.test(resource.data.reason) ? resource.data.reason : '当前网站未接入正式的负责人身份核验与授权。'}</p>{resource.data?.ownerPhoneMasked && <p className="help">绑定手机号 {resource.data.ownerPhoneMasked}</p>}</div>
            <Button secondary onClick={resource.reload}>重新核验<SketchIcon name="arrow" size={19}/></Button>
        </section>
        <div className="svc-admin-layout">
            <section className="svc-section"><h2>管理范围</h2><p className="help">以下区段在正式授权后开放实际操作。</p><ol className="svc-admin-list">{sections.map(([icon, title, description], index) => <li key={title}><span className="svc-section-number">{String(index + 1).padStart(2, '0')}</span><div><h3><SketchIcon name={icon} size={22}/>{title}</h3><p>{description}</p></div></li>)}</ol></section>
            <aside className="svc-admin-guide"><h2>正式开通前</h2><ol className="svc-numbered-steps"><li><strong>接入身份核验</strong><p>建立正式身份认证与负责人授权服务。</p></li><li><strong>完成本人绑定</strong><p>由服务端核验负责人本人授权与账户绑定关系。</p></li><li><strong>核对实际能力</strong><p>确认审核、交接及交易通道可用后，再开放对应操作。</p></li></ol><p className="svc-note">普通登录、浏览身份切换或在前端填写角色均不能取得后台权限。当前网站仅展示授权条件与管理范围。</p></aside>
        </div>
    </section>;
}
