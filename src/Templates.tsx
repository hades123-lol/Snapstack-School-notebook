import { useState } from 'react'
import { ClipboardList, FlaskConical, NotebookPen, Users } from 'lucide-react'
import { id } from './model'
import { Modal } from './ui'

type Template = { id: string; name: string; sections: string[] }
const storageKey = 'snapstack:note-templates'
const builtIn = [
  { id: 'lecture', name: 'Lecture notes', sections: ['Topic', 'Key points', 'Examples', 'Questions to review'], icon: NotebookPen },
  { id: 'lab', name: 'Lab report', sections: ['Objective', 'Materials', 'Procedure', 'Results', 'Conclusion'], icon: FlaskConical },
  { id: 'group', name: 'Group meeting', sections: ['Agenda', 'Discussion', 'Decisions', 'Next steps'], icon: Users },
]

function loadTemplates(): Template[] {
  try {
    const items: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    if (!Array.isArray(items)) return []
    return items.filter(item => typeof item?.id === 'string' && typeof item.name === 'string'
      && Array.isArray(item.sections) && item.sections.every((section: unknown) => typeof section === 'string'))
  } catch { return [] }
}

export function Templates({ onCreate, onClose }: { onCreate: (name: string, sections: string[]) => void; onClose: () => void }) {
  const [custom, setCustom] = useState(loadTemplates)
  const [selected, setSelected] = useState(builtIn[0].id)
  const [editing, setEditing] = useState<Template>()
  const [sections, setSections] = useState('')
  const [error, setError] = useState('')
  const selectedTemplate = [...builtIn, ...custom].find(item => item.id === selected)
  const userTemplate = custom.find(item => item.id === selected)

  function edit(template: Template = { id: id(), name: '', sections: [] }) {
    setEditing(template)
    setSections(template.sections.join('\n'))
    setError('')
  }

  function save() {
    if (!editing) return
    const name = editing.name.trim()
    const headings = sections.split('\n').map(section => section.trim()).filter(Boolean)
    if (!name || !headings.length || headings.length > 20) {
      setError('Enter a name and 1 to 20 headings, one per line.')
      return
    }
    const value = { ...editing, name, sections: headings }
    const next = [...custom.filter(item => item.id !== value.id), value]
    try { localStorage.setItem(storageKey, JSON.stringify(next)) }
    catch { setError('This device couldn’t save your template.'); return }
    setCustom(next)
    setSelected(value.id)
    setEditing(undefined)
  }

  return <Modal title="Note templates" onClose={onClose}>
    {editing ? <form onSubmit={event => { event.preventDefault(); save() }}>
      <div className="modal-body feature-fields">
        <label className="field">Template name<input autoFocus required maxLength={60} value={editing.name}
          onChange={event => setEditing({ ...editing, name: event.target.value })} /></label>
        <label className="field">Section headings<textarea required rows={5} maxLength={1500} value={sections}
          onChange={event => setSections(event.target.value)} placeholder={'One heading per line'} /></label>
        {error && <p role="alert" className="error-message">{error}</p>}
      </div>
      <footer className="modal-footer"><button type="button" className="button secondary" onClick={() => setEditing(undefined)}>Cancel</button>
        <button className="button primary" type="submit">Save template</button></footer>
    </form> : <>
      <div className="modal-body feature-fields">
        <fieldset className="template-options">
          <legend>Choose a layout</legend>
          {[...builtIn, ...custom.map(item => ({ ...item, icon: ClipboardList }))].map(({ id, name, icon: Icon }) =>
            <label key={id}><input type="radio" name="note-template" checked={selected === id} onChange={() => setSelected(id)} />
              <Icon size={17} aria-hidden="true" />{name}</label>)}
        </fieldset>
        {selectedTemplate && <div className="template-preview"><strong>Sections</strong><ul>{selectedTemplate.sections.map((section, index) =>
          <li key={index}>{section}</li>)}</ul></div>}
        <div className="button-row template-actions">
          <button className="button secondary" onClick={() => edit()}>New custom template</button>
          {userTemplate && <button className="button secondary" onClick={() => edit(userTemplate)}>Edit template</button>}
        </div>
      </div>
      <footer className="modal-footer"><button className="button secondary" onClick={onClose}>Cancel</button>
        <button className="button primary" disabled={!selectedTemplate} onClick={() => {
          if (selectedTemplate) onCreate(selectedTemplate.name, selectedTemplate.sections)
        }}>Use template</button></footer>
    </>}
  </Modal>
}
