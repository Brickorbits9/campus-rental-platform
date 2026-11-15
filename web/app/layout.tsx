import type {Metadata} from 'next';
import './globals.css';
export const metadata: Metadata =
{
    title: '校园租赁 · 珠海校区',
    description: '好东西，借着用。中山大学珠海校区的设备租赁与平台交接。',
    openGraph: {title: '校园租赁 · 好东西，借着用。', description: '让闲置流动，让需要刚好被满足。', locale: 'zh_CN', type: 'website', images: ['/illustrations/campus-sharing.webp']},
    icons: {icon: '/favicon.svg'}
};
export default function RootLayout({children}: Readonly<{children: React.ReactNode}>)
{
    return <html lang="zh-CN"><body>{children}</body></html>;
}
