const
{
    ensure
} = require('./errors');

const minuteMs = 60000;
const hourMs = 3600000;
const dayMs = 86400000;
const offsetMs = 8 * hourMs;
const inactiveStatuses = ['completed', 'cancelled', 'rejected', 'closed', 'expired'];

function assertTimestamp(value)
{
    ensure(Number.isSafeInteger(value) && value >= 0, 'INVALID_TIME', '时间无效');
    return value;
}

function parseMinute(value, fallback)
{
    if (value === undefined || value === null)
    {
        return fallback;
    }
    if (typeof value === 'number')
    {
        return value <= 24 ? value * 60 : value;
    }
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(value));
    ensure(match && Number(match[1]) <= 24 && Number(match[2]) < 60, 'INVALID_SERVICE_HOURS', '交接时段设置无效');
    return Number(match[1]) * 60 + Number(match[2]);
}

function getServiceConfig(settings = Object.create(null))
{
    const service = settings.serviceHours || settings;
    const startMinute = parseMinute(service.start === undefined ? service.startHour : service.start, 18 * 60);
    const endMinute = parseMinute(service.end === undefined ? service.endHour : service.end, 20 * 60);
    const slotMinutes = service.slotMinutes || settings.slotMinutes || 15;
    const capacity = service.capacity || settings.slotCapacity || 2;
    ensure(Number.isInteger(startMinute) && Number.isInteger(endMinute) && startMinute >= 0 && endMinute <= 1440 && startMinute < endMinute, 'INVALID_SERVICE_HOURS', '交接时段设置无效');
    ensure(Number.isInteger(slotMinutes) && slotMinutes > 0 && slotMinutes <= endMinute - startMinute && (endMinute - startMinute) % slotMinutes === 0, 'INVALID_SLOT_LENGTH', '交接预约间隔无效');
    ensure(Number.isInteger(capacity) && capacity >= 1, 'INVALID_SLOT_CAPACITY', '交接容量无效');
    return (
    {
        startMinute,
        endMinute,
        slotMinutes,
        capacity
    });
}

function getLocalParts(timestamp)
{
    assertTimestamp(timestamp);
    const date = new Date(timestamp + offsetMs);
    return (
    {
        year: date.getUTCFullYear(),
        month: date.getUTCMonth() + 1,
        day: date.getUTCDate(),
        minute: date.getUTCHours() * 60 + date.getUTCMinutes(),
        seconds: date.getUTCSeconds(),
        milliseconds: date.getUTCMilliseconds(),
        dayStart: Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - offsetMs
    });
}

function isServiceSlot(timestamp, settings = Object.create(null))
{
    if (!Number.isSafeInteger(timestamp) || timestamp < 0)
    {
        return false;
    }
    const config = getServiceConfig(settings);
    const local = getLocalParts(timestamp);
    return local.minute >= config.startMinute && local.minute < config.endMinute && (local.minute - config.startMinute) % config.slotMinutes === 0 && local.seconds === 0 && local.milliseconds === 0;
}

function validateReservation(input)
{
    const
    {
        startAt,
        endAt,
        now,
        settings = Object.create(null)
    } = input || Object.create(null);
    assertTimestamp(startAt);
    assertTimestamp(endAt);
    assertTimestamp(now);
    ensure(endAt > startAt, 'INVALID_RENTAL_WINDOW', '归还时间须晚于领取时间');
    ensure(endAt - startAt >= dayMs, 'RENTAL_TOO_SHORT', '租期最短为连续24小时');
    ensure(startAt - now >= dayMs, 'RESERVATION_TOO_SOON', '请至少提前24小时预约');
    ensure(isServiceSlot(startAt, settings) && isServiceSlot(endAt, settings), 'OUTSIDE_SERVICE_HOURS', '请选择开放时段内的15分钟交接预约时间');
    return (
    {
        startAt,
        endAt
    });
}

function assertRentalWindow(startAt, endAt, now, settings = Object.create(null))
{
    return validateReservation(
    {
        startAt,
        endAt,
        now,
        settings
    });
}

function addServiceHours(timestamp, hours, settings = Object.create(null))
{
    assertTimestamp(timestamp);
    ensure(Number.isFinite(hours) && hours >= 0 && hours <= 10000, 'INVALID_SERVICE_DURATION', '服务时长无效');
    const config = getServiceConfig(settings);
    let cursor = timestamp;
    let remaining = hours * hourMs;
    let iterations = 0;
    while (remaining > 0)
    {
        const local = getLocalParts(cursor);
        const openAt = local.dayStart + config.startMinute * minuteMs;
        const closeAt = local.dayStart + config.endMinute * minuteMs;
        if (cursor < openAt)
        {
            cursor = openAt;
        }
        else if (cursor >= closeAt)
        {
            cursor = local.dayStart + dayMs + config.startMinute * minuteMs;
            continue;
        }
        const available = closeAt - cursor;
        const used = Math.min(remaining, available);
        cursor += used;
        remaining -= used;
        iterations += 1;
        ensure(iterations <= 20000, 'INVALID_SERVICE_DURATION', '服务时长超出可处理范围');
    }
    return cursor;
}

function calculateOwnerDeadline(createdAt, startAt, settings = Object.create(null))
{
    assertTimestamp(startAt);
    assertTimestamp(createdAt);
    const deadline = Math.min(addServiceHours(createdAt, 2, settings), startAt - 2 * hourMs);
    ensure(deadline > createdAt, 'OWNER_CONFIRMATION_WINDOW_CLOSED', '此预约已没有足够的确认时间');
    return deadline;
}

function getOwnerConfirmDeadline(createdAt, startAt, settings = Object.create(null))
{
    return calculateOwnerDeadline(createdAt, startAt, settings);
}

function isActiveReservation(reservation, now)
{
    if (!reservation || inactiveStatuses.includes(reservation.status))
    {
        return false;
    }
    const expiresAt = reservation.expiresAt || (reservation.status === 'pendingPayment' ? reservation.paymentDeadline : reservation.status === 'pendingOwner' ? reservation.confirmDeadline : null);
    return !Number.isSafeInteger(now) || !Number.isSafeInteger(expiresAt) || expiresAt > now;
}

function overlaps(startAt, endAt, otherStart, otherEnd, bufferMs = 2 * hourMs)
{
    return startAt < otherEnd + bufferMs && endAt + bufferMs > otherStart;
}

function hasConflict(startAt, endAt, reservations = [], excludedId, now)
{
    assertTimestamp(startAt);
    assertTimestamp(endAt);
    ensure(endAt > startAt, 'INVALID_RENTAL_WINDOW', '归还时间须晚于领取时间');
    return reservations.some((reservation) =>
    {
        if (!isActiveReservation(reservation, now) || (excludedId && (reservation.id === excludedId || reservation.orderId === excludedId)))
        {
            return false;
        }
        return Number.isSafeInteger(reservation.startAt) && Number.isSafeInteger(reservation.endAt) && overlaps(startAt, endAt, reservation.startAt, reservation.endAt);
    });
}

function unavailableRange(entry)
{
    if (typeof entry === 'string')
    {
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(entry);
        if (!match)
        {
            return null;
        }
        const startAt = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) - offsetMs;
        const parts = getLocalParts(startAt);
        if (parts.year !== Number(match[1]) || parts.month !== Number(match[2]) || parts.day !== Number(match[3]))
        {
            return null;
        }
        return (
        {
            startAt,
            endAt: startAt + dayMs
        });
    }
    if (entry && Number.isSafeInteger(entry.startAt) && Number.isSafeInteger(entry.endAt) && entry.endAt > entry.startAt)
    {
        return entry;
    }
    return null;
}

function normalizeUnavailable(entries = [])
{
    ensure(Array.isArray(entries), 'INVALID_UNAVAILABLE_DATES', '不可租日期格式无效');
    return entries.map((entry) =>
    {
        const range = unavailableRange(entry);
        ensure(range, 'INVALID_UNAVAILABLE_DATES', '请填写有效的不可租日期');
        return range;
    });
}

function assertAvailable(item, startAt, endAt, occupancies = [], ignoreOrderId, now)
{
    ensure(item && item.status === 'approved', 'ITEM_UNAVAILABLE', '该设备暂不可租');
    ensure(!hasConflict(startAt, endAt, occupancies, ignoreOrderId, now), 'SCHEDULE_CONFLICT', '所选时间已被预约，请选择其他档期');
    const blocked = normalizeUnavailable(item.unavailable || []);
    ensure(!blocked.some((range) => overlaps(startAt, endAt, range.startAt, range.endAt, 0)), 'ITEM_DATE_BLOCKED', '该设备在所选日期暂停出租');
    const overdue = occupancies.some((reservation) => isActiveReservation(reservation, now) && reservation.status === 'renting' && reservation.orderId !== ignoreOrderId && reservation.id !== ignoreOrderId && Number.isSafeInteger(now) && now > reservation.endAt + 30 * minuteMs);
    ensure(!overdue, 'ITEM_AWAITING_RETURN', '设备上一笔租赁尚未归还，请联系平台确认');
    return true;
}

function getSlotKey(timestamp, siteId = 'zhuhai-main')
{
    const parts = getLocalParts(timestamp);
    const pad = (value) => String(value).padStart(2, '0');
    return `${siteId}_${parts.year}${pad(parts.month)}${pad(parts.day)}_${pad(Math.floor(parts.minute / 60))}${pad(parts.minute % 60)}`;
}

function assertSlotCapacity(timestamp, reservations = [], settings = Object.create(null), excludedId)
{
    ensure(isServiceSlot(timestamp, settings), 'OUTSIDE_SERVICE_HOURS', '请选择开放时段内的交接时间');
    const config = getServiceConfig(settings);
    const count = reservations.filter((reservation) =>
    {
        const identity = reservation.orderId || reservation.id;
        const at = reservation.slotAt === undefined ? reservation.at : reservation.slotAt;
        return !inactiveStatuses.includes(reservation.status) && (!excludedId || identity !== excludedId) && at === timestamp;
    }).length;
    ensure(count < config.capacity, 'SLOT_FULL', '该交接时段已满，请选择其他时间');
    return config.capacity - count;
}

function nextServiceSlots(now, count = 8, settings = Object.create(null))
{
    assertTimestamp(now);
    ensure(Number.isInteger(count) && count >= 0 && count <= 1000, 'INVALID_SLOT_COUNT', '预约数量无效');
    const config = getServiceConfig(settings);
    const step = config.slotMinutes * minuteMs;
    const earliest = now + dayMs;
    let cursor = earliest;
    const slots = [];
    while (slots.length < count)
    {
        const local = getLocalParts(cursor);
        const openAt = local.dayStart + config.startMinute * minuteMs;
        const closeAt = local.dayStart + config.endMinute * minuteMs;
        if (cursor < openAt)
        {
            cursor = openAt;
        }
        else if (cursor >= closeAt)
        {
            cursor = local.dayStart + dayMs + config.startMinute * minuteMs;
        }
        else
        {
            cursor = openAt + Math.ceil((cursor - openAt) / step) * step;
        }
        if (cursor < local.dayStart + config.endMinute * minuteMs && isServiceSlot(cursor, settings))
        {
            slots.push(cursor);
            cursor += step;
        }
    }
    return slots;
}

module.exports =
{
    minuteMs,
    hourMs,
    dayMs,
    getServiceConfig,
    getLocalParts,
    isServiceSlot,
    validateReservation,
    assertRentalWindow,
    addServiceHours,
    calculateOwnerDeadline,
    getOwnerConfirmDeadline,
    isActiveReservation,
    overlaps,
    hasConflict,
    normalizeUnavailable,
    assertAvailable,
    getSlotKey,
    assertSlotCapacity,
    nextServiceSlots
};
