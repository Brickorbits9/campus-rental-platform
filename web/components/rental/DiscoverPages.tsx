'use client';
import {useEffect, useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {call, money, type Entity} from '@/lib/rental/client';
import {usePlatform, useResource} from '@/lib/rental/context';
import {Button, EmptyState, PageHeading, ResourceState} from './Ui';
import {HeroDrawing, SketchIcon} from './Sketch';

function realPhoto(value: unknown): value is string
{
    return typeof value === 'string' && Boolean(value) && !/placeholder|assets\/(products|icons)|\/(private|verification|evidence)\//i.test(value);
}
export function EquipmentCard({item, verified, index = 0}: {item: Entity; verified: boolean; index?: number})
{
    const {guard, navigate} = usePlatform();
    const photo = [item.coverImage, ...(item.images || [])].find(realPhoto);
    function openItem()
    {
        if (guard()) navigate('/equipment/' + encodeURIComponent(item.id));
    }
    return <article className="equipment-card">
        <button className="equipment-image-button" onClick={openItem} aria-label={`查看${item.title}`}>
            {photo ? <img className="equipment-image" src={photo} alt={item.title}/> : <div className="photo-placeholder"><SketchIcon name="camera" size={80}/><span>设备实拍待补充</span><span className="pencil-mark">{String(index + 1).padStart(2, '0')}</span></div>}
        </button>
        <div className="equipment-card-copy">
            <p className="eyebrow">{item.category}</p>
            <h3><button onClick={openItem}>{item.title}</button></h3>
            <p>{item.description}</p>
            {verified ? <div className="card-prices"><strong><small>¥ </small>{money(item.dailyRentCents)}<small> / 天</small></strong><div>{item.weeklyRentCents != null && <span>周租 ¥{money(item.weeklyRentCents)}</span>}<span>可退押金 ¥{money(item.depositCents)}</span></div><button className="circle-arrow" aria-label={`查看${item.title}详情`} onClick={openItem}><SketchIcon name="arrow" size={20}/></button></div> : <button className="locked-price" onClick={openItem}><SketchIcon name="lock" size={19}/><span>登录认证后查看租金</span><span className="circle-arrow"><SketchIcon name="arrow" size={20}/></span></button>}
        </div>
    </article>;
}
function CategoryRow({choose, current = '全部', home = false}: {choose: (category: string) => void; current?: string; home?: boolean})
{
    return <div className={`category-row ${home ? 'home-categories' : ''}`} aria-label="设备分类">
        {[['全部','bag'],['影像数码','camera'],['学习办公','laptop'],['户外运动','tent'],['生活用品','sun'],['兴趣娱乐','play']].map(([name, icon]) => <button key={name} onClick={() => choose(name)} className={current === name ? 'selected' : ''} aria-pressed={current === name}><SketchIcon name={icon}/><span>{name}</span></button>)}
    </div>;
}
export function HomePage()
{
    const {guard, navigate} = usePlatform();
    const {data, error, loading, reload} = useResource('getCatalog');
    return <>
        <section className="home-hero">
            <div className="hero-copy">
                <p className="eyebrow">中山大学 · 珠海校区</p>
                <h1>好东西，<br/><span className="drawn-underline">借着用。</span></h1>
                <p className="hero-description">让闲置流动，让需要刚好被满足。<br/>需要的时候借来，用完之后好好归还。</p>
                <div className="hero-actions"><Button onClick={() => navigate('/rentals')}>去逛逛 <SketchIcon name="arrow" size={23}/></Button><button className="text-link" onClick={() => guard() && navigate('/publish')}>我有闲置 <SketchIcon name="plus" size={18}/></button></div>
            </div>
            <div className="hero-art"><HeroDrawing/></div>
        </section>
        <CategoryRow home choose={category => guard() && navigate('/rentals?category=' + encodeURIComponent(category))}/>
        <section className="discovery-section">
            <div className="section-heading"><div><p className="eyebrow">就在同一个校园</p><h2>校园好物</h2></div><button className="text-link" onClick={() => navigate('/rentals')}>全部好物 <SketchIcon name="arrow" size={22}/></button></div>
            <ResourceState loading={loading} error={error} reload={reload}/>
            {data && <div className="equipment-grid">{data.items.map((item: Entity, index: number) => <EquipmentCard key={item.id} item={item} index={index} verified={Boolean(data.verified)}/>)}</div>}
            {!loading && !error && data?.items.length === 0 && <EmptyState title="好物正在准备中" description="通过审核的设备会在这里和大家见面。"/>}
        </section>
        <section className="how-it-works">
            <div><p className="eyebrow">借用小指南</p><h2>借得明白，<br/>用得安心。</h2><p>同校认证，平台统一交接。</p><button className="text-link" onClick={() => navigate('/rules')}>看看租赁规则 <SketchIcon name="arrow" size={20}/></button></div>
            <ol>{[['01','挑一件，刚好需要的','核对设备、配件和实拍，选好使用的时间。'],['02','约好时间，来取','出租人确认后付款，再按约由平台统一交接。'],['03','好好使用，好好归还','平台验收后，按订单规则处理押金与结算。']].map(([n,title,text]) => <li key={n}><span className="step-number">{n} /</span><h3>{title}</h3><p>{text}</p></li>)}</ol>
        </section>
    </>;
}
export function CatalogPage()
{
    const params = useSearchParams();
    const {session, guard} = usePlatform();
    const verified = session.user?.verificationStatus === 'approved';
    const [query, setQuery] = useState(params.get('q') || '');
    const [appliedQuery, setAppliedQuery] = useState(params.get('q') || '');
    const [category, setCategory] = useState(params.get('category') || '全部');
    const [sort, setSort] = useState('latest');
    const [range, setRange] = useState({min: '', max: ''});
    const [appliedRange, setAppliedRange] = useState({min: '', max: ''});
    const [filterOpen, setFilterOpen] = useState(false);
    const payload = verified ? {query: appliedQuery, category, sort, ...(appliedRange.min ? {minPriceCents: Math.round(Number(appliedRange.min) * 100)} : {}), ...(appliedRange.max ? {maxPriceCents: Math.round(Number(appliedRange.max) * 100)} : {})} : {};
    const {data, error, loading, reload} = useResource('getCatalog', payload);
    return <>
        <div className="catalog-heading">
            <PageHeading title="校园好物" description="需要的时候借来，用完之后好好归还。"/>
            <form className="catalog-search" onSubmit={event => {event.preventDefault(); if (guard()) setAppliedQuery(query);}}><SketchIcon name="search" size={24}/><input aria-label="搜索设备名称或型号" value={query} onChange={event => setQuery(event.target.value)} placeholder="搜索设备名称或型号"/><Button>搜索</Button></form>
        </div>
        <CategoryRow current={category} choose={value => {if (guard()) setCategory(value);}}/>
        <div className="catalog-toolbar"><p><strong>{data?.items.length ?? '—'}</strong> 件校内好物</p><div><label className="sort-select"><span className="sr-only">排序方式</span><select value={sort} onChange={event => {if (guard()) setSort(event.target.value);}}><option value="latest">最新发布</option><option value="priceAsc">日租从低到高</option><option value="priceDesc">日租从高到低</option></select></label><button className="text-link" onClick={() => {if (guard()) setFilterOpen(value => !value);}}>租金筛选 <SketchIcon name={filterOpen ? 'close' : 'plus'} size={17}/></button></div></div>
        {filterOpen && <form className="filter-panel" onSubmit={event => {event.preventDefault(); setAppliedRange(range);}}><label>最低日租<input type="number" step="0.01" min="0" value={range.min} onChange={event => setRange({...range, min: event.target.value})}/></label><span>—</span><label>最高日租<input type="number" step="0.01" min={range.min || 0} value={range.max} onChange={event => setRange({...range, max: event.target.value})}/></label><Button>应用筛选</Button><Button type="button" secondary onClick={() => {setRange({min: '', max: ''}); setAppliedRange({min: '', max: ''});}}>重置</Button></form>}
        <ResourceState loading={loading} error={error} reload={reload}/>
        {data && (data.items.length ? <div className="equipment-grid catalog-grid">{data.items.map((item: Entity, index: number) => <EquipmentCard key={item.id} item={item} index={index} verified={data.verified}/>)}</div> : <EmptyState title="这次还没找到" description="换个关键词或调整筛选，再找找看。" action={<Button secondary onClick={() => {setQuery(''); setAppliedQuery(''); setCategory('全部'); setRange({min: '', max: ''}); setAppliedRange({min: '', max: ''});}}>清除筛选</Button>}/>)}
        <p className="catalog-footnote"><SketchIcon name="shield" size={21}/> 同校认证 · 平台统一交接 · 费用依订单规则计算</p>
    </>;
}
function defaultDates()
{
    const start = new Date(Date.now() + 2 * 86400000);
    const end = new Date(Date.now() + 3 * 86400000);
    return {start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10), startTime: '18:00', endTime: '18:00'};
}
export function DetailPage({itemId}: {itemId: string})
{
    const {navigate, notify, guard, session} = usePlatform();
    const {data, error, loading, reload} = useResource('getItem', {itemId});
    const [dates, setDates] = useState(defaultDates);
    const [quote, setQuote] = useState<Entity | null>(null);
    const [quoteError, setQuoteError] = useState('');
    const [quoting, setQuoting] = useState(false);
    const [agreement, setAgreement] = useState(false);
    const [busy, setBusy] = useState(false);
    const [photoIndex, setPhotoIndex] = useState(0);
    const item = data?.item;
    const photos: string[] = Array.from(new Set([item?.coverImage, ...(item?.images || [])].filter(realPhoto)));
    const own = item?.ownerId === session.user?.id;
    const period = {itemId, startAt: new Date(dates.start + 'T' + dates.startTime + ':00+08:00').getTime(), endAt: new Date(dates.end + 'T' + dates.endTime + ':00+08:00').getTime()};
    useEffect(() =>
    {
        if (!item || own) return;
        let active = true;
        setQuoting(true);
        setQuote(null);
        setQuoteError('');
        call('quoteOrder', period).then(result => {if (active) setQuote(result.quote);}).catch(reason => {if (active) setQuoteError(reason.message);}).finally(() => {if (active) setQuoting(false);});
        return () => {active = false;};
    }, [item, itemId, dates.start, dates.end, dates.startTime, dates.endTime, own]);
    async function requestOrder()
    {
        if (!guard() || busy || !quote || quoting) return;
        if (!agreement) return notify('请先确认租赁规则和费用。');
        setBusy(true);
        try
        {
            const result = await call('createOrder', {...period, agreementAccepted: true});
            navigate('/orders/' + result.order.id);
        }
        catch (reason) {notify((reason as Error).message);}
        finally {setBusy(false);}
    }
    return <><button className="breadcrumb" onClick={() => navigate('/rentals')}><SketchIcon name="back" size={20}/> 回到好物目录</button><ResourceState loading={loading} error={error} reload={reload}/>{item && <><div className="detail-layout"><section className="detail-gallery">{photos.length ? <><a className="detail-main-photo" href={photos[photoIndex] || photos[0]} target="_blank" rel="noreferrer"><img src={photos[photoIndex] || photos[0]} alt={item.title}/></a><div className="gallery-thumbs">{photos.map((photo, index) => <button className={index === photoIndex ? 'selected' : ''} onClick={() => setPhotoIndex(index)} key={photo} aria-label={`查看第${index + 1}张设备照片`}><img src={photo} alt=""/></button>)}</div></> : <div className="detail-no-photo"><SketchIcon name="camera" size={125}/><p>设备实拍待补充</p><span className="hand-note">照片齐了，再放心借。</span></div>}</section><section className="detail-intro"><p className="eyebrow">{item.category} / 校园好物</p><h1>{item.title}</h1><p>{item.description}</p><div className="detail-prices"><strong><small>¥</small>{money(item.dailyRentCents)}<small> / 天</small></strong><div>{item.weeklyRentCents != null && <p>周租 <b>¥{money(item.weeklyRentCents)}</b> / 7天</p>}<p>可退押金 <b>¥{money(item.depositCents)}</b></p></div></div><div className="ruled-facts">{[['设备型号',item.model],['功能成色',item.condition],['随附配件',item.accessories],['已有损伤',item.existingDamage]].map(([label,value]) => <div key={label}><span>{label}</span><p>{value || '待出租者补充，交付时核对。'}</p></div>)}</div></section></div>{own ? <Button onClick={() => navigate('/publish?itemId=' + item.id)}>编辑资料与出租档期</Button> : <div className="booking-layout"><section className="panel booking-panel"><div className="section-heading"><h2>挑个合适的租期</h2><SketchIcon name="calendar" size={35}/></div><div className="date-pair"><div><label>领取日期<input type="date" value={dates.start} min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)} onChange={event => setDates({...dates, start: event.target.value})}/></label><label>领取时间<select value={dates.startTime} onChange={event => setDates({...dates, startTime: event.target.value})}>{['18:00','18:15','18:30','18:45','19:00','19:15','19:30','19:45'].map(time => <option key={time}>{time}</option>)}</select></label></div><SketchIcon name="arrow" size={27}/><div><label>归还日期<input type="date" value={dates.end} min={dates.start} onChange={event => setDates({...dates, end: event.target.value})}/></label><label>归还时间<select value={dates.endTime} onChange={event => setDates({...dates, endTime: event.target.value})}>{['18:00','18:15','18:30','18:45','19:00','19:15','19:30','19:45'].map(time => <option key={time}>{time}</option>)}</select></label></div></div><p className="help">提前24小时预约，18:00–20:00按15分钟取还。最短租期为连续24小时。</p>{data.availability.length > 0 && <details><summary>查看已占用档期</summary>{data.availability.map((entry: Entity, index: number) => <p key={index}>{new Date(entry.startAt).toLocaleString('zh-CN')} — {new Date(entry.endAt).toLocaleString('zh-CN')}</p>)}</details>}{quoteError && <p className="callout" role="status">{quoteError}</p>}</section><section className="panel quote-panel"><h2>费用小账本</h2>{quoting ? <p role="status">正在重新计算…</p> : quote ? <dl className="fee-list"><div><dt>租金 · {quote.days}天</dt><dd>¥{money(quote.rentCents)}</dd></div><div><dt>平台服务费</dt><dd>¥{money(quote.borrowerFeeCents)}</dd></div><div><dt>可退押金</dt><dd>¥{money(quote.depositCents)}</dd></div><div className="fee-total"><dt>确认后应付</dt><dd>¥{money(quote.payableCents)}</dd></div></dl> : <p className="muted">当前没有完整报价。请根据租期区域的提示调整或补齐设备资料。</p>}<label className="inline-checkbox"><input type="checkbox" checked={agreement} onChange={event => setAgreement(event.target.checked)}/><span>我已核对设备、租期和费用，同意<button className="inline-link" onClick={() => navigate('/rules')}>租赁规则</button>。</span></label><Button disabled={!quote || quoting || busy} onClick={requestOrder}>{busy ? '正在提交…' : '申请租赁'}<SketchIcon name="arrow" size={22}/></Button><p className="help">出租人确认前不付款。平台统一交接，不公开双方联系方式。</p></section></div>}</> }</>;
}
