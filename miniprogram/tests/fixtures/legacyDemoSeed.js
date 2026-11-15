function createDemoSeed(now)
{
    const identity =
    {
        campus: '中山大学珠海校区',
        phoneMasked: '演示号码',
        phoneVerified: true,
        verificationStatus: 'approved',
        ageBand: 'adult',
        createdAt: now
    };
    const users =
    {
        demoBorrower: Object.assign(
        {
        }, identity,
        {
            id: 'demoBorrower',
            nickname: '想租点东西的同学',
            identityType: 'student',
            roles: []
        }),
        demoOwner: Object.assign(
        {
        }, identity,
        {
            id: 'demoOwner',
            nickname: '分享闲置的同学',
            identityType: 'student',
            roles: []
        }),
        demoAdmin: Object.assign(
        {
        }, identity,
        {
            id: 'demoAdmin',
            nickname: '平台管理员',
            identityType: 'staff',
            roles: ['admin', 'reviewer', 'support', 'operator', 'finance']
        }),
        demoPending: Object.assign(
        {
        }, identity,
        {
            id: 'demoPending',
            nickname: '新来的同学',
            verificationStatus: 'unverified',
            phoneVerified: true,
            identityType: 'student',
            roles: []
        })
    };
    const rows = [
        ['camera', '富士 X100 复古相机', '影像数码', '带着相机，去记录珠海的海风', 5000, 5000, 'demoOwner', '相机、原装电池、充电器、肩带', '镜身有轻微使用痕迹，镜片通透，功能正常。'],
        ['pocket', '口袋云台相机', '影像数码', '社团拍摄与日常记录都顺手', 2800, 2000, 'demoOwner', '云台相机、保护壳、数据线、收纳包', '机身保存完整，云台与收音正常。'],
        ['tablet', '平板与手写笔', '学习办公', '赶作业、做笔记，轻装去图书馆', 2500, 0, 'demoOwner', '平板、手写笔、保护套、充电器', '屏幕有保护膜，边框有细小旧痕。'],
        ['projector', '便携投影仪', '生活用品', '把宿舍的晚上，留给一场电影', 2000, 1500, 'demoOwner', '投影仪、电源、遥控器、HDMI线', '投影及遥控正常，适合室内使用。'],
        ['camping', '双人露营套装', '户外运动', '找个晴天，去草地上坐一会儿', 1800, 1800, 'demoOwner', '帐篷、地钉、防潮垫、收纳袋', '已清洁晾晒，边角有正常使用痕迹。'],
        ['racket', '羽毛球拍一对', '户外运动', '下课约场球，不必重新买装备', 1200, 0, 'demoOwner', '球拍两支、拍套、羽毛球三只', '拍框及网线完好，握把已更新。'],
        ['console', '掌上游戏机', '兴趣娱乐', '周末休息，借一点快乐', 3500, 3000, 'demoOwner', '主机、手柄、保护包、充电器', '按键摇杆正常，账户已退出并清除个人资料。']
    ];
    const items =
    {
    };
    rows.forEach(function createItem(row, index)
    {
        const id = 'demo-' + row[0];
        items[id] =
        {
            id: id,
            title: row[1],
            category: row[2],
            description: row[3],
            model: row[1],
            dailyRentCents: row[4],
            depositCents: row[5],
            ownerId: row[6],
            accessories: row[7],
            condition: row[8],
            existingDamage: row[8],
            images: ['/assets/products/' + row[0] + '.png'],
            status: 'approved',
            unavailable: [],
            occupancies: [],
            createdAt: now - index * 3600000,
            approvedAt: now,
            sourceConfirmed: true
        };
    });
    items['demo-pending-item'] = Object.assign(
    {
    }, items['demo-camera'],
    {
        id: 'demo-pending-item',
        title: '待审核的摄影三脚架',
        description: '这是一件等待平台审核的演示设备',
        model: '轻便摄影三脚架',
        dailyRentCents: 1500,
        depositCents: 1000,
        status: 'pending',
        ownerId: 'demoBorrower',
        images: ['/assets/products/camera.png']
    });
    const settings =
    {
        platform:
        {
            id: 'platform',
            campus: '中山大学珠海校区',
            acceptingOrders: true,
            couponsEnabled: false,
            serviceHours:
            {
                start: '18:00',
                end: '20:00',
                slotMinutes: 15,
                capacity: 2
            },
            announcements: ['校内取还，闲置也能有新去处'],
            banners: [
            {
                id: 'demo-welcome',
                title: '不常用的，不必买',
                subtitle: '把闲置分享给同校的人',
                image: '/assets/products/camera.png'
            }],
            stationName: '珠海校区预约交接点',
            stationAddress: '演示点位，实际场地待落实',
            minAdvanceHours: 24,
            bufferHours: 2,
            ownerConfirmServiceHours: 2,
            paymentTimeoutMinutes: 15,
            timezone: 'Asia/Shanghai'
        }
    };
    return (
    {
        users: users,
        items: items,
        settings: settings,
        orders:
        {
        },
        messages:
        {
        },
        tickets:
        {
        },
        credentials:
        {
        },
        verifications:
        {
        },
        coupons:
        {
        },
        couponClaims:
        {
        },
        audit:
        {
        },
        outbox:
        {
        },
        slots:
        {
        },
        financeOperations:
        {
        },
        paymentIntents:
        {
        }
    });
}

module.exports =
{
    createDemoSeed: createDemoSeed
};
