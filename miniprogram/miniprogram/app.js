const api = require('./services/api');

App(
{
    globalData:
    {
        user: null,
        settings:
        {

        },
        capabilities:
        {

        },
        mode: api.getMode()
    },
    onLaunch()
    {
        this.refreshSession().catch(() =>
        {

        });
    },
    async refreshSession()
    {
        const session = await api.call('getSession',
        {

        });
        this.globalData.user = session.user || null;
        this.globalData.settings = session.settings ||
        {

        };
        this.globalData.capabilities = session.capabilities ||
        {

        };
        this.globalData.mode = api.getMode();
        return session;
    }
});
