function createDomainError(code, message)
{
    const error = new Error(message);
    error.code = code;
    return error;
}

function ensure(condition, code, message)
{
    if (!condition)
    {
        throw createDomainError(code, message);
    }
}

module.exports =
{
    createDomainError,
    ensure
};
