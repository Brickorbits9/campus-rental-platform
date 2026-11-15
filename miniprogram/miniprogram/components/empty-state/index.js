Component(
{
    properties:
    {
        loading: Boolean,
        error: String,
        title: String,
        description: String,
        variant: String
    },
    methods:
    {
        retry()
        {
            this.triggerEvent('retry');
        }
    }
});
