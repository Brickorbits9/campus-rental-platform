const
{
    ensure
} = require('./errors');

const handoffRules =
{
    ownerDrop:
    {
        statuses: ['pendingDropoff'],
        participant: 'ownerId',
        nextStatus: 'pendingPickup',
        nextCustodyStatus: 'platform'
    },
    borrowerPickup:
    {
        statuses: ['pendingPickup'],
        participant: 'borrowerId',
        nextStatus: 'renting',
        nextCustodyStatus: 'borrower'
    },
    borrowerReturn:
    {
        statuses: ['renting'],
        participant: 'borrowerId',
        nextStatus: 'pendingInspection',
        nextCustodyStatus: 'platform'
    },
    ownerCollect:
    {
        statuses: ['pendingResolution', 'completed'],
        participant: 'ownerId',
        nextStatus: 'pendingResolution',
        nextCustodyStatus: 'owner'
    }
};

function validateHandoff(order, purpose)
{
    const rule = handoffRules[purpose];
    ensure(rule, 'INVALID_HANDOFF_PURPOSE', '交接用途无效');
    ensure(order && rule.statuses.includes(order.status), 'ORDER_STATE_INVALID', '当前订单尚未进入此交接环节');
    if (purpose === 'ownerCollect')
    {
        ensure(!['owner', 'returnedToOwner', 'collected'].includes(order.custodyStatus), 'HANDOFF_ALREADY_COMPLETED', '设备已经取回');
    }
    return (
    {
        participantId: order[rule.participant],
        nextStatus: purpose === 'ownerCollect' && order.status === 'completed' ? 'completed' : rule.nextStatus,
        nextCustodyStatus: rule.nextCustodyStatus
    });
}

function sameHash(first, second)
{
    if (typeof first !== 'string' || typeof second !== 'string' || first.length === 0 || first.length !== second.length)
    {
        return false;
    }
    let result = 0;
    for (let index = 0; index < first.length; index += 1)
    {
        result |= first.charCodeAt(index) ^ second.charCodeAt(index);
    }
    return result === 0;
}

function validateCredential(credential, order, userId, purpose, codeHash, now)
{
    const rule = validateHandoff(order, purpose);
    ensure(credential && credential.orderId === order.id && credential.purpose === purpose, 'INVALID_CREDENTIAL', '交接凭证与订单或用途不匹配');
    const subjectId = credential.userId || credential.subjectId;
    ensure(subjectId === rule.participantId && userId === rule.participantId, 'CREDENTIAL_OWNER_MISMATCH', '请使用本人的交接凭证');
    ensure((credential.usedAt === undefined || credential.usedAt === null) && !credential.revokedAt && credential.used !== true && !['used', 'revoked', 'expired'].includes(credential.status), 'CREDENTIAL_ALREADY_USED', '此交接凭证已使用或失效');
    ensure(Number.isSafeInteger(now) && Number.isSafeInteger(credential.expiresAt) && credential.expiresAt > now, 'CREDENTIAL_EXPIRED', '交接凭证已过期，请重新获取');
    ensure(!credential.issuedAt || credential.issuedAt <= now, 'INVALID_CREDENTIAL', '交接凭证尚未生效');
    ensure(sameHash(credential.codeHash || credential.hash, codeHash), 'INVALID_CREDENTIAL', '交接凭证不正确');
    return credential;
}

function isCancellationAllowed(order)
{
    return Boolean(order && ['pendingOwner', 'pendingPayment', 'pendingDropoff', 'pendingPickup'].includes(order.status));
}

function getOrderActions(order, user)
{
    if (!order || !user)
    {
        return [];
    }
    const actions = [];
    if (order.ownerId === user.id)
    {
        if (order.status === 'pendingOwner')
        {
            actions.push('acceptOrder', 'rejectOrder');
        }
        if (order.status === 'pendingDropoff')
        {
            actions.push('ownerDrop');
        }
        if (['pendingResolution', 'completed'].includes(order.status) && !['owner', 'returnedToOwner', 'collected'].includes(order.custodyStatus))
        {
            actions.push('ownerCollect');
        }
        if (order.inspection && !order.inspection.ownerConfirmedAt)
        {
            actions.push('confirmInspection');
        }
        if (order.extension && order.extension.status === 'pendingOwner')
        {
            actions.push('respondExtension');
        }
    }
    if (order.borrowerId === user.id)
    {
        if (isCancellationAllowed(order))
        {
            actions.push('cancelOrder');
        }
        if (order.status === 'pendingPayment')
        {
            actions.push('payOrder');
        }
        if (order.status === 'pendingPickup')
        {
            actions.push('borrowerPickup');
        }
        if (order.status === 'renting')
        {
            actions.push('borrowerReturn', 'requestExtension');
        }
        if (order.extension && order.extension.status === 'pendingPayment')
        {
            actions.push('payExtension');
        }
    }
    if (order.ownerId === user.id || order.borrowerId === user.id)
    {
        actions.push('createTicket');
    }
    return actions;
}

module.exports =
{
    handoffRules,
    validateHandoff,
    validateCredential,
    sameHash,
    isCancellationAllowed,
    getOrderActions
};
