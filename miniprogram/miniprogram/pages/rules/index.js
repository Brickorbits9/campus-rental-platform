const api = require('../../services/api');
const kit = require('../../components/helpers');

Page(
{
    data:
    {
        loading: true,
        error: '',
        type: 'rental',
        title: '',
        paragraphs: [],
        version: ''
    },
    ...kit.commonMethods(),
    onLoad(options)
    {
        this.setData(
        {
            type: options.type || 'rental'
        });
        this.loadData();
    },
    loadData()
    {
        return kit.load(this, async () =>
        {
            const result = await api.call('getRules',
            {
                type: this.data.type
            });
            this.setData(
            {
                title: result.title,
                paragraphs: Array.isArray(result.content) ? result.content : String(result
                    .content || '').split(/\n+/).filter(Boolean),
                version: result.version
            });
        });
    },
    changeType(event)
    {
        this.setData(
        {
            type: event.currentTarget.dataset.type
        });
        this.loadData();
    }
});
