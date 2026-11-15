function sanitizePublicText(value, hidePrices = true)
{
    let text = typeof value === 'string' ? value : '';
    text = text.replace(/1[3-9]\d{9}/g, '联系方式由平台处理');
    text = text.replace(/(?:微信号?|v信|vx|wechat)\s*[:：]?\s*[A-Za-z0-9_-]{4,}/gi, '联系方式由平台处理');
    if (hidePrices)
    {
        text = text.replace(/[¥￥]\s*\d+(?:\.\d{1,2})?/g, '？');
        text = text.replace(/\d+(?:\.\d{1,2})?\s*(?:元|块|rmb|cny)(?:\s*\/\s*(?:天|日|周|星期|小时))?/gi, '？');
        text = text.replace(/(?:日租|周租|租金|押金|价格|租费|佣金)\s*[:：]?\s*\d+(?:\.\d{1,2})?/g, '费用待验证后查看');
        text = text.replace(/\d+(?:\.\d{1,2})?\s*\/\s*(?:天|日|周|星期|小时)/g, '？');
    }
    return text;
}

function sanitizeItem(item, verified)
{
    if (!item)
    {
        return null;
    }
    const result = Object.create(null);
    const fields = ['id', 'title', 'category', 'description', 'model', 'condition', 'accessories', 'existingDamage', 'status', 'campus'];
    fields.forEach((key) =>
    {
        if (Object.prototype.hasOwnProperty.call(item, key))
        {
            if (typeof item[key] === 'string')
            {
                result[key] = sanitizePublicText(item[key], !verified);
            }
            else if (key === 'accessories' && Array.isArray(item[key]))
            {
                result[key] = item[key].filter((entry) => typeof entry === 'string').map((entry) => sanitizePublicText(entry, !verified));
            }
        }
    });
    if (Number.isSafeInteger(item.createdAt))
    {
        result.createdAt = item.createdAt;
    }
    result.images = Array.isArray(item.images) ? item.images.filter((entry) => typeof entry === 'string' && !/(?:^|\/)(?:verification|evidence|private)(?:\/|$)/i.test(entry)) : [];
    result.imagePending = item.imagePending === true;
    result.priceHidden = !verified;
    if (verified)
    {
        result.dailyRentCents = item.dailyRentCents;
        if (item.weeklyRentCents !== undefined && item.weeklyRentCents !== null)
        {
            result.weeklyRentCents = item.weeklyRentCents;
            result.weeklyPricingMode = item.weeklyPricingMode || 'bestPrice';
        }
        result.depositCents = item.depositCents;
        result.unavailable = Array.isArray(item.unavailable) ? item.unavailable : [];
    }
    return result;
}

module.exports =
{
    sanitizePublicText,
    sanitizeItem
};
