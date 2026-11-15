module.exports = Object.assign(
    Object.create(null),
    require('./errors'),
    require('./money'),
    require('./time'),
    require('./permissions'),
    require('./catalog'),
    require('./orders'),
    require('./ownerAccess'),
    require('./inventory')
);
