import type { Template } from '@shared/types'
import { Copy, Pencil, Trash2 } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Dialog, confirmDialog, promptDialog } from '../../components/ui'
import { getItem } from '../../state/library'
import { reportError, toast } from '../../state/ui'
import { openTemplateEditor } from '../../state/workspace'
import { newNoteAndOpen } from '../library/Sidebar'
import { t } from '../../i18n'

const nameOf = (template: Template): string => (template.builtin ? t(template.name) : template.name)

/**
 * Choose a template for a new note, and manage custom templates.
 * Templates are optional starting points: the note created from one is an
 * ordinary note that can be restructured freely.
 */
export function TemplatesDialog({ parentId, onClose }: { parentId: string | null; onClose: () => void }): ReactNode {
  const [templates, setTemplates] = useState<Template[] | null>(null)
  const [selected, setSelected] = useState('builtin-blank')
  const [name, setName] = useState('')

  const reload = (): void => {
    window.athar.api
      .listTemplates()
      .then(setTemplates)
      .catch((error) => reportError(error, t('Could not load templates')))
  }
  useEffect(reload, [])

  const chosen = templates?.find((template) => template.id === selected)
  const folder = getItem(parentId)

  const create = (): void => {
    if (!chosen) return
    void newNoteAndOpen(parentId, chosen.id, name.trim() || (chosen.id === 'builtin-blank' ? undefined : nameOf(chosen)))
    onClose()
  }

  const duplicate = async (template: Template): Promise<void> => {
    const copyName = await promptDialog({ title: t('New template'), label: t('Template name'), initial: t('{name} (copy)', { name: nameOf(template) }), confirmLabel: t('Create') })
    if (!copyName) return
    try {
      const id = crypto.randomUUID()
      await window.athar.api.saveTemplate({ ...template, id, name: copyName, builtin: false, description: template.builtin ? template.description : template.description || t('Custom template'), updatedAt: Date.now() })
      toast(t('Template “{copyName}” created', { copyName: copyName }), 'success')
      setSelected(id)
      reload()
    } catch (error) {
      reportError(error, t('Could not create the template'))
    }
  }

  const remove = async (template: Template): Promise<void> => {
    if (!(await confirmDialog({ title: t('Delete template?'), message: t('“{name}” will be deleted. Notes already created from it are not affected.', { name: template.name }), confirmLabel: t('Delete'), danger: true }))) return
    try {
      await window.athar.api.deleteTemplate(template.id)
      setSelected('builtin-blank')
      reload()
    } catch (error) {
      reportError(error, t('Could not delete the template'))
    }
  }

  return (
    <Dialog
      title={t('New note from template')}
      size="xwide"
      onClose={onClose}
      onSubmit={create}
      footer={
        <>
          {chosen && (
            <span className="left row">
              <button className="btn ghost" onClick={() => void duplicate(chosen)} title={t('Make an editable copy of this template')}>
                <Copy size={14} /> {t('Duplicate')}
              </button>
              {!chosen.builtin && (
                <>
                  <button
                    className="btn ghost"
                    onClick={() => {
                      openTemplateEditor(chosen.id, chosen.name)
                      onClose()
                    }}
                  >
                    <Pencil size={14} /> {t('Edit template')}
                  </button>
                  <button className="btn ghost" onClick={() => void remove(chosen)}>
                    <Trash2 size={14} /> {t('Delete')}
                  </button>
                </>
              )}
            </span>
          )}
          <button className="btn" onClick={onClose}>
            {t('Cancel')}
          </button>
          <button className="btn primary" disabled={!chosen} onClick={create}>
            {t('Create note')}
          </button>
        </>
      }
    >
      <div className="field-row">
        <label>{t('Note name')}</label>
        <input className="field" dir="auto" placeholder={chosen && chosen.id !== 'builtin-blank' ? nameOf(chosen) : t('Untitled note')} value={name} onChange={(event) => setName(event.target.value)} />
        <span className="hint" style={{ flex: 'none' }}>
          {t('in')} {folder ? `“${folder.name}”` : t('Library')}
        </span>
      </div>
      {!templates ? (
        <div className="spinner" style={{ margin: 30 }} />
      ) : (
        <div className="template-grid">
          {templates.map((template) => (
            <button key={template.id} className={`template-card ${template.id === selected ? 'on' : ''}`} onClick={() => setSelected(template.id)} onDoubleClick={create}>
              <span className="name" dir="auto">
                {nameOf(template)}
              </span>
              <span className="desc">{template.builtin ? t(template.description) : template.description}</span>
              <span className="tag">{template.builtin ? t('Built-in') : t('Custom')}</span>
            </button>
          ))}
        </div>
      )}
      <p className="hint" style={{ marginTop: 14 }}>
        {t('To make your own template, open any note and choose File ▸ Save as template, or duplicate one here and edit it.')}
      </p>
    </Dialog>
  )
}
