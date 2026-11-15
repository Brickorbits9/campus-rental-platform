'use client';
import {useCallback, useEffect, useRef, useState} from 'react';
import {usePathname, useRouter} from 'next/navigation';
import {getSession, type Session} from '@/lib/rental/client';
import {Platform} from '@/lib/rental/context';
import {HomePage, CatalogPage, DetailPage} from './DiscoverPages';
import {ProfilePage, LoginPage, VerificationPage, PublishPage, MyItemsPage, AccountPage} from './AccountPages';
import {OrdersPage, OrderDetailPage, MessagesPage, TicketsPage, TicketDetailPage, CouponsPage, RulesPage, AdminPage} from './ServicePages';
import {Button, EmptyState} from './Ui';
import {BrandMark, SketchIcon} from './Sketch';

export function RentalApp()
{
    const pathname = usePathname() || '/';
    const router = useRouter();
    const [session, setSession] = useState<Session>({user: null, role: 'guest', demo: true});
    const [ready, setReady] = useState(false);
    const [sessionError, setSessionError] = useState('');
    const [promptOpen, setPromptOpen] = useState(false);
    const [toast, setToast] = useState('');
    const dialog = useRef<HTMLDialogElement>(null);
    const navigate = useCallback((path: string) => {router.push(path);}, [router]);
    const refreshSession = useCallback(async () =>
    {
        try
        {
            setSession(await getSession());
            setSessionError('');
            setReady(true);
        }
        catch (reason)
        {
            setSessionError((reason as Error).message);
        }
    }, []);
    useEffect(() => {refreshSession();}, [refreshSession]);
    useEffect(() => {window.scrollTo({top: 0, behavior: 'instant'});}, [pathname]);
    useEffect(() =>
    {
        if (!toast) return;
        const timeout = setTimeout(() => setToast(''), 4500);
        return () => clearTimeout(timeout);
    }, [toast]);
    useEffect(() =>
    {
        if (promptOpen && dialog.current && !dialog.current.open) dialog.current.showModal();
        if (!promptOpen && dialog.current?.open) dialog.current.close();
    }, [promptOpen]);
    function guard()
    {
        if (session.user?.verificationStatus === 'approved') return true;
        setPromptOpen(true);
        return false;
    }
    function protectedNavigate(path: string)
    {
        if (guard()) navigate(path);
    }
    const restricted = ['/equipment/', '/publish', '/my-items', '/orders', '/messages', '/support', '/tickets/', '/coupons', '/account'].some(prefix => pathname.startsWith(prefix));
    const blocked = restricted && session.user?.verificationStatus !== 'approved';
    function renderPage()
    {
        if (blocked) return <EmptyState title={session.user ? '完成认证，再往下看看。' : '先登录，我们再认识一下。'} description="你可以继续逛首页和好物目录。完成校内认证后，再看租金、发布设备和申请租赁。" action={<div className="dialog-actions"><Button onClick={() => navigate(session.user ? '/verification' : '/login')}>{session.user ? '查看认证' : '去登录'}</Button><Button secondary onClick={() => navigate('/rentals')}>继续逛逛</Button></div>}/>;
        if (pathname === '/') return <HomePage/>;
        if (pathname === '/rentals') return <CatalogPage/>;
        if (pathname.startsWith('/equipment/')) return <DetailPage itemId={decodeURIComponent(pathname.split('/')[2] || '')}/>;
        if (pathname === '/my') return <ProfilePage/>;
        if (pathname === '/login') return <LoginPage/>;
        if (pathname === '/verification') return <VerificationPage/>;
        if (pathname === '/publish') return <PublishPage/>;
        if (pathname === '/my-items') return <MyItemsPage/>;
        if (pathname === '/account') return <AccountPage/>;
        if (pathname === '/orders') return <OrdersPage/>;
        if (pathname.startsWith('/orders/')) return <OrderDetailPage/>;
        if (pathname === '/messages') return <MessagesPage/>;
        if (pathname === '/support') return <TicketsPage/>;
        if (pathname.startsWith('/tickets/')) return <TicketDetailPage/>;
        if (pathname === '/coupons') return <CouponsPage/>;
        if (pathname === '/rules') return <RulesPage/>;
        if (pathname === '/admin') return <AdminPage/>;
        return <EmptyState title="这一页还没画好。" description="没有找到你要的页面，回到好物目录继续逛逛吧。" action={<Button onClick={() => navigate('/rentals')}>回到目录</Button>}/>;
    }
    return <Platform.Provider value={{session, refreshSession, navigate, guard, notify: setToast}}>
        <a className="skip-link" href="#main-content">跳到主要内容</a>

        <header className="site-header"><div className="header-inner"><button className="wordmark" onClick={() => navigate('/')} aria-label="校园租赁首页"><BrandMark/><span>校园租赁<small>珠海校区 · 好物共享</small></span></button><nav className="main-nav" aria-label="主要导航">{[['/','首页'],['/rentals','租赁'],['/my','我的']].map(([path,label]) => <button key={path} className={pathname === path ? 'active' : ''} onClick={() => navigate(path)} aria-current={pathname === path ? 'page' : undefined}>{label}</button>)}</nav><div className="header-actions"><button className="header-publish" onClick={() => protectedNavigate('/publish')} aria-label="发布出租物品"><SketchIcon name="plus" size={21}/><span>发布闲置</span></button><button className="account-button" onClick={() => navigate(session.user ? '/my' : '/login')} aria-label={session.user ? '我的账户' : '登录'}><SketchIcon name="user" size={24}/><span>{session.user ? '我的账户' : '登录'}</span></button></div></div></header>
        <main className={`site-main ${pathname === '/' ? 'home-main' : 'inner-main'}`} id="main-content">{sessionError ? <EmptyState title="这页暂时没连上。" description={sessionError} action={<Button onClick={refreshSession}>重新连接</Button>}/> : ready ? renderPage() : <div className="initial-loading" role="status"><SketchIcon name="bag" size={48}/><span>正在翻开校园好物册…</span></div>}</main>
        <footer className="site-footer"><div className="footer-top"><div><button className="footer-brand" onClick={() => navigate('/')}><BrandMark size={32}/> 校园租赁</button><p>闲着的好物，也有下一场好故事。</p></div><div className="footer-links"><button onClick={() => navigate('/rules')}>租赁规则</button><button onClick={() => navigate('/rules?type=service')}>服务协议</button><button onClick={() => navigate('/rules?type=privacy')}>隐私政策</button><button onClick={() => protectedNavigate('/support')}>找平台帮忙</button></div></div><div className="footer-bottom"><span>中山大学珠海校区 · 网站体验版 · 暂未开放真实交易</span><span>好好使用，好好归还。<SketchIcon name="heart" size={19}/></span></div></footer>
        <dialog className="login-dialog" ref={dialog} onCancel={() => setPromptOpen(false)} onClose={() => setPromptOpen(false)}><button className="dialog-close" aria-label="关闭提示" onClick={() => setPromptOpen(false)}><SketchIcon name="close"/></button><SketchIcon name="user" size={55}/><h2>{session.user ? (session.user.verificationStatus === 'pending' ? '认证还在审核中' : '请先完成认证') : '请先登录'}</h2><p>{session.user?.verificationStatus === 'pending' ? '资料正在核验，你可以先继续逛逛首页和租赁目录。' : '登录并完成校内认证后，就能查看租金、发布设备和申请租赁。现在也可以先随便逛逛。'}</p><div className="dialog-actions"><Button secondary onClick={() => setPromptOpen(false)}>继续浏览</Button><Button onClick={() => {setPromptOpen(false); navigate(session.user ? '/verification' : '/login');}}>{session.user ? '查看认证' : '去登录'}<SketchIcon name="arrow" size={20}/></Button></div></dialog>
        {toast && <div className="toast" role="status"><SketchIcon name="note" size={23}/><span>{toast}</span><button aria-label="关闭提示" onClick={() => setToast('')}><SketchIcon name="close" size={20}/></button></div>}
    </Platform.Provider>;
}
