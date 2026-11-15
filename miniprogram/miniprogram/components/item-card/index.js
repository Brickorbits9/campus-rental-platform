Component(
{
    properties:
    {
        item: Object,
        verified: Boolean,
        large: Boolean
    },
    observers:
    {
        item(item)
        {
            const image = item && (item.images && item.images[0] || item.image) || '';
            this.setData(
            {
                photo: image,
                hasPhoto: Boolean(image && !image.startsWith('/assets/products/') && !image.includes('-placeholder.'))
            });
        },
        'item.dailyRentCents, item.depositCents, item.weeklyRentCents'(value, deposit, weekly)
        {
            this.setData(
            {
                price: value === undefined ? '' : (value / 100).toFixed(value % 100 ? 2 : 0),
                deposit: deposit === undefined || deposit === null ? '' : (deposit / 100).toFixed(deposit % 100 ? 2 : 0),
                weeklyPrice: weekly === undefined || weekly === null ? '' : (weekly / 100).toFixed(weekly % 100 ? 2 : 0)
            });
        }
    },
    data:
    {
        price: '',
        deposit: '',
        weeklyPrice: '',
        photo: '',
        hasPhoto: false
    },
    methods:
    {
        selectItem()
        {
            this.triggerEvent('select',
            {
                itemId: this.data.item.id
            });
        }
    }
});
