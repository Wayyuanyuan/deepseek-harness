/** Mount image preprocessing preferences in DSH General Settings. */
window.__ModuleLoader__.load({
  id: '@deepseek-ai/dsh-b1-image-preprocess',
  factory(require) {
    const { createElement: h } = require('react')
    const { SettingsForm, SettingsFormModel, SettingsValueField, Switch, settingsTextField } =
      require('@deepseek-ai/dsh-client-ui-primitives')
    const id = 'image-preprocess'
    const namespace = 'settings.image-preprocess'
    const en = {
      enabled: 'Image preprocessing',
      provider: 'Vision provider ID',
      model: 'Vision model ID',
      required: 'Required when image preprocessing is enabled',
      overridden: 'Overridden',
      reset: 'Reset to default',
      unavailable: 'Image preprocessing settings are unavailable',
      readOnly: 'Settings are read-only',
      save: 'Save',
      saving: 'Saving…',
      saveFailed: 'Could not save image preprocessing settings',
    }
    const zh = {
      enabled: '图片预处理',
      provider: '视觉提供商 ID',
      model: '视觉模型 ID',
      required: '开启图片预处理时必填',
      overridden: '已覆盖',
      reset: '恢复默认',
      unavailable: '图片预处理设置暂不可用',
      readOnly: '设置为只读',
      save: '保存',
      saving: '保存中…',
      saveFailed: '未能保存图片预处理设置',
    }

    function VisionSettings({ useVisionSettings, edit, resetField, save, discard, t }) {
      const { shell, enabled, provider, model } = useVisionSettings(state => state)
      const disabled = !shell.writable || shell.saving
      const incomplete = enabled && (!provider.text.trim() || !model.text.trim())
      const field = (name, draft) => h(SettingsValueField, {
        ...draft,
        id: `${id}-${name}`,
        label: t(name),
        overriddenLabel: t('overridden'),
        resetLabel: t('reset'),
        invalidLabel: t('required'),
        invalid: draft.invalid || (enabled && !draft.text.trim()),
        disabled,
        onEdit: text => edit(name, text),
        onReset: () => resetField(name),
      })
      return h('div', {
        style: { padding: '16px 0', borderBottom: '0.5px solid var(--dsw-alias-border-l2)' },
      }, h(SettingsForm, {
        labels: {
          unavailable: t('unavailable'), readOnly: t('readOnly'), saveFailed: t('saveFailed'),
          save: t('save'), saving: t('saving'),
        },
        state: { ...shell, invalid: shell.invalid || incomplete },
        onSave: save,
        onDiscard: discard,
      },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 } },
        h('span', { style: { fontSize: 14, lineHeight: '20px' } }, t('enabled')),
        h(Switch, { checked: enabled, disabled, label: t('enabled'), onChange: next => edit('enabled', String(next)) })),
      field('provider', provider),
      field('model', model)))
    }

    function apply(ctx) {
      ctx.effect(() => ctx.locale.register(namespace, { en, zh }), `${id}: settings translations`)
      const form = new SettingsFormModel(ctx.configForms.get(id), [
        {
          field: 'enabled',
          format: value => String(value === true),
          parse: text => ({ kind: 'set', value: text === 'true' }),
        },
        settingsTextField('provider'),
        settingsTextField('model'),
      ])
      const store = form.bind(() => ({
        shell: form.shell(),
        enabled: form.field('enabled').text === 'true',
        provider: form.field('provider'),
        model: form.field('model'),
      }))
      ctx.effect(() => () => form.dispose(), `${id}: settings drafts`)
      ctx.effect(() => ctx.configForms.whileServed([id], () =>
        ctx.slots.inject('settings.general.item', () => ctx.slots.register({
          name: 'settings.general.item',
          id,
          order: 25,
          locale: namespace,
          inject: () => ({ hooks: { visionSettings: store }, ...form.actions() }),
        }, VisionSettings))), `${id}: settings form`)
    }

    return { apply, inject: ['slots', 'locale', 'configForms'] }
  },
})
