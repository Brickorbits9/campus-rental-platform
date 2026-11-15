const
{
    ensure
} = require('./errors');

const roleGroups =
{
    admin: ['admin'],
    review: ['admin', 'reviewer', 'review'],
    reviewer: ['admin', 'reviewer', 'review'],
    handoff: ['admin', 'handoff', 'operator', 'operations'],
    operator: ['admin', 'handoff', 'operator', 'operations'],
    operations: ['admin', 'handoff', 'operator', 'operations'],
    finance: ['admin', 'finance'],
    support: ['admin', 'support', 'customerService'],
    staff: ['admin', 'reviewer', 'review', 'handoff', 'operator', 'operations', 'finance', 'support', 'customerService']
};

function assertLoggedIn(user)
{
    ensure(user && typeof user.id === 'string' && user.id.length > 0 && user.status !== 'deleted', 'LOGIN_REQUIRED', '请先登录验证');
    return user;
}

function assertVerified(user)
{
    assertLoggedIn(user);
    ensure(user.phoneVerified === true && user.verificationStatus === 'approved' && !['suspended', 'disabled', 'deletionPending'].includes(user.status), 'VERIFICATION_REQUIRED', '请先登录验证');
    if (user.ageBand === 'minor')
    {
        ensure(user.guardianVerified === true || user.guardianConsentVerified === true, 'GUARDIAN_VERIFICATION_REQUIRED', '请等待平台完成监护核验');
    }
    return user;
}

function hasStaffRole(user, role = 'staff')
{
    if (!user || typeof user.id !== 'string' || ['suspended', 'disabled', 'deleted'].includes(user.status))
    {
        return false;
    }
    const allowed = roleGroups[role] || [role, 'admin'];
    return Array.isArray(user.roles) && user.roles.some((candidate) => allowed.includes(candidate));
}

function assertStaff(user, role = 'staff')
{
    assertLoggedIn(user);
    ensure(hasStaffRole(user, role), 'FORBIDDEN', '当前账户没有此操作权限');
    return user;
}

function assertOrderParticipant(order, user)
{
    assertLoggedIn(user);
    ensure(order && (order.ownerId === user.id || order.borrowerId === user.id), 'FORBIDDEN', '无权查看或操作此订单');
    return user;
}

function assertNotSelfRental(item, user)
{
    assertVerified(user);
    ensure(item && item.ownerId !== user.id, 'SELF_RENTAL_FORBIDDEN', '不能租用自己发布的设备');
    return true;
}

function canAccessOrder(order, user)
{
    return Boolean(order && user && (order.ownerId === user.id || order.borrowerId === user.id || hasStaffRole(user)));
}

function sanitizeUser(user)
{
    if (!user)
    {
        return null;
    }
    const result = Object.create(null);
    const fields = ['id', 'nickname', 'avatar', 'phoneMasked', 'phoneVerified', 'verificationStatus', 'roles', 'campus', 'identityType', 'ageBand', 'guardianVerified', 'createdAt', 'status', 'verificationReason'];
    fields.forEach((key) =>
    {
        if (Object.prototype.hasOwnProperty.call(user, key))
        {
            result[key] = user[key];
        }
    });
    return result;
}

module.exports =
{
    assertLoggedIn,
    assertVerified,
    hasStaffRole,
    assertStaff,
    assertOrderParticipant,
    assertNotSelfRental,
    canAccessOrder,
    sanitizeUser
};
