const api = require('../../services/api');
const kit = require('../../components/helpers');

Page(
{
    data:
    {
        loading: true,
        error: '',
        busy: false,
        user: null,
        realName: '',
        identityIndex: 0,
        identities: ['在校学生', '教职工', '校内工作人员'],
        ageIndex: 0,
        ages: ['已满18周岁', '未满18周岁'],
        proofFiles: [],
        uploading: false,
        uploadFailed: false,
        fieldErrors:
        {
        },
        guardianConsent: false,
        consent: false
    },
    ...kit.commonMethods(),
    bindField(event)
    {
        const field = event.currentTarget.dataset.field;
        this.setData(
        {
            [field]: event.detail.value,
            ['fieldErrors.' + field]: ''
        });
    },
    showFieldError(field, message)
    {
        this.setData(
        {
            ['fieldErrors.' + field]: message
        });
        wx.showToast(
        {
            title: message,
            icon: 'none'
        });
    },
    onShow()
    {
        this.loadData();
    },
    loadData()
    {
        return kit.load(this, async () =>
        {

        });
    },
    chooseIdentity(event)
    {
        this.setData(
        {
            identityIndex: Number(event.detail.value)
        });
    },
    chooseAge(event)
    {
        this.setData(
        {
            ageIndex: Number(event.detail.value)
        });
    },
    changeConsent(event)
    {
        this.setData(
        {
            consent: event.detail.value.includes('yes'),
            'fieldErrors.consent': ''
        });
    },
    changeGuardian(event)
    {
        this.setData(
        {
            guardianConsent: event.detail.value.includes('yes'),
            'fieldErrors.guardianConsent': ''
        });
    },
    async chooseProof()
    {
        if (this.data.busy) return;
        this.setData(
        {
            uploading: true,
            uploadFailed: false
        });
        const result = await kit.run(this, async () =>
        {
            const files = await kit.uploadImages('verification', 3 - this.data.proofFiles
                .length);
            this.setData(
            {
                proofFiles: this.data.proofFiles.concat(files),
                'fieldErrors.proofFiles': ''
            });
            return files;
        });
        this.setData(
        {
            uploading: false,
            uploadFailed: result === null
        });
    },
    useDemoProof()
    {
        if (api.isDemo()) this.setData(
        {
            proofFiles: ['/assets/products/tablet.png'],
            'fieldErrors.proofFiles': ''
        });
    },
    async submit()
    {
        this.setData(
        {
            fieldErrors:
            {
            }
        });
        if (!this.data.realName.trim()) return this.showFieldError('realName', '请填写姓名');
        if (!this.data.proofFiles.length) return this.showFieldError('proofFiles', '请上传校内身份材料');
        if (!this.data.consent) return this.showFieldError('consent', '请确认资料用途');
        if (this.data.ageIndex === 1 && !this.data.guardianConsent) return this.showFieldError('guardianConsent', '请确认监护核验安排');
        await kit.run(this, async () =>
        {
            await api.call('submitVerification',
            {
                realName: this.data.realName.trim(),
                identityType: ['student', 'staff', 'worker'][this.data.identityIndex],
                ageBand: this.data.ageIndex === 0 ? 'adult' : 'minor',
                proofFiles: this.data.proofFiles,
                guardianConsent: this.data.guardianConsent
            });
            await this.loadData();
        }, '认证申请已提交');
    },
    login()
    {
        wx.redirectTo(
        {
            url: '/pages/login/index'
        });
    }
});
