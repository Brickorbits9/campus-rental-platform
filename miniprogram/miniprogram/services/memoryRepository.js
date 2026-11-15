function cloneValue(value)
{
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function matchesFilter(record, filters)
{
    return Object.keys(filters ||
    {
    }).every(function matchKey(key)
    {
        const expected = filters[key];
        const actual = record[key];
        if (Array.isArray(expected))
        {
            return expected.indexOf(actual) !== -1;
        }
        return actual === expected;
    });
}

function createMemoryRepository(initialState, onChange)
{
    let state = cloneValue(initialState ||
    {
    });
    let queue = Promise.resolve();

    function createView(readState, writeState)
    {
        return (
        {
            async get(collection, id)
            {
                return cloneValue((readState()[collection] ||
                {
                })[id] || null);
            },
            async list(collection, filters)
            {
                return Object.values(readState()[collection] ||
                {
                }).filter(function filterRecord(record)
                {
                    return matchesFilter(record, filters);
                }).map(cloneValue);
            },
            async set(collection, id, value)
            {
                const current = readState();
                if (!current[collection])
                {
                    current[collection] =
                    {
                    };
                }
                current[collection][id] = Object.assign(
                {
                }, cloneValue(value),
                {
                    id: id
                });
                writeState(current);
                return cloneValue(current[collection][id]);
            },
            async remove(collection, id)
            {
                const current = readState();
                if (current[collection])
                {
                    delete current[collection][id];
                }
                writeState(current);
            }
        });
    }

    function flush(nextState)
    {
        state = nextState;
        if (onChange)
        {
            onChange(cloneValue(state));
        }
    }

    const repository = createView(function readState()
    {
        return state;
    }, flush);

    repository.transaction = function runTransaction(callback)
    {
        const operation = queue.then(async function applyTransaction()
        {
            let staged = cloneValue(state);
            const transaction = createView(function readStage()
            {
                return staged;
            }, function writeStage(nextState)
            {
                staged = nextState;
            });
            const result = await callback(transaction);
            flush(staged);
            return result;
        });
        queue = operation.catch(function recoverQueue()
        {
            return undefined;
        });
        return operation;
    };

    repository.snapshot = function snapshot()
    {
        return cloneValue(state);
    };

    return repository;
}

module.exports =
{
    createMemoryRepository: createMemoryRepository
};
