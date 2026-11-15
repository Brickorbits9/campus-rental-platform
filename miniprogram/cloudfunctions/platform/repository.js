const collectionNames = ['users', 'items', 'orders', 'settings', 'messages', 'tickets', 'credentials', 'verifications', 'coupons', 'couponClaims', 'audit', 'outbox', 'slots', 'financeOperations', 'paymentIntents', 'deletionRequests', 'requestLimits', 'webhookEvents'];

function createRepository(database)

{
    function collection(name, source)
    {
        if (!collectionNames.includes(name))
        {
            throw new Error('集合未在允许列表中');
        }
        return (source || database).collection(name);
    }

    function plain(data, id)

    {
        if (!data)
        {
            return null;
        }
        const result = Object.assign(
        {
        }, data,
        {
            id: data.id || data._id || id
        });
        delete result._id;
        delete result._openid;
        return result;
    }

    async function get(name, id, source)

    {
        try
        {
            const result = await collection(name, source).doc(String(id)).get();
            return plain(result.data, id);
        }
        catch (error)
        {
            if (String(error.errCode || error.code || '').includes('NOT_FOUND') || /document.*not.*exist|document.*not.*found|文档不存在/i.test(error.message || ''))
            {
                return null;
            }
            throw error;
        }
    }

    async function set(name, id, value, source)

    {
        const data = Object.assign(
        {
        }, value,
        {
            id: String(id)
        });
        delete data._id;
        delete data._openid;
        await collection(name, source).doc(String(id)).set(
        {
            data
        });
        return data;
    }

    async function remove(name, id, source)

    {
        await collection(name, source).doc(String(id)).remove();
    }

    return (

        {
            get,
            set,
            remove,
            async list(name, filters)
            {
                const records = [];
                let offset = 0;
                while (true)
                {
                    const response = await collection(name).where(filters ||
                    {
                    }).skip(offset).limit(100).get();
                    const batch = response.data || [];
                    records.push(...batch.map((entry) => plain(entry)));
                    if (batch.length < 100)
                    {
                        return records;
                    }
                    offset += 100;
                    if (offset > 20000)
                    {
                        throw new Error('查询数据量过大，请缩小范围');
                    }
                }
            },
            async transaction(callback)
            {
                return database.runTransaction(async (transaction) =>
                {
                    return callback(
                    {
                        get(name, id)
                        {
                            return get(name, id, transaction);
                        },
                        set(name, id, value)
                        {
                            return set(name, id, value, transaction);
                        },
                        remove(name, id)
                        {
                            return remove(name, id, transaction);
                        }
                    });
                });
            }
        });
}

module.exports =

    {
        createRepository,
        collectionNames
    };
