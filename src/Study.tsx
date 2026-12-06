import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpenCheck, Check, Flame, Lightbulb, Plus, RotateCcw, Sparkles, Target, Trash2, X } from 'lucide-react'
import { id, titleOf, type Flashcard, type Note, type Subject } from './model'
import { Modal, Select } from './ui'
import { kindLabels } from './autoCards'
import { buildQuestion, hintFor, judge, modeLabels, shuffled, type StudyMode } from './quiz'
import { useSettings } from './settings'

const intervals = [1, 3, 7, 14, 30]
export function gradeCard(card: Flashcard, remembered: boolean, now = Date.now()): Flashcard {
  if (!remembered) return { ...card, streak: 0, dueAt: now, reviewedAt: now }
  const days = intervals[Math.min(card.streak, intervals.length - 1)]
  return { ...card, streak: card.streak + 1, dueAt: now + days * 86_400_000, reviewedAt: now }
}

export function FlashcardEditor({ note, source, selection, onSave, onClose }: {
  note: Note; source: string; selection: string; onSave: (card: Flashcard) => void; onClose: () => void
}) {
  const [answer, setAnswer] = useState(selection)
  const [prompt, setPrompt] = useState(selection && source.includes(selection) ? source.replace(selection, '___') : '')
  const [hint, setHint] = useState('')
  const [error, setError] = useState('')
  return <Modal title="Make flashcard" onClose={onClose}>
    <form onSubmit={event => {
      event.preventDefault()
      if (!prompt.trim() || !answer.trim()) { setError('Enter a prompt and an answer.'); return }
      onSave({ id: id(), noteId: note.id, prompt: prompt.trim(), answer: answer.trim(), streak: 0, dueAt: Date.now(), reviewedAt: 0, kind: prompt.includes('___') ? 'cloze' : 'basic', ...(hint.trim() ? { hint: hint.trim() } : {}) })
    }}>
      <div className="modal-body feature-fields">
        <p className="help">{titleOf(note)}</p>
        {source && <blockquote className="card-source">{source}</blockquote>}
        <label className="field">Answer<textarea autoFocus value={answer} onChange={event => { setAnswer(event.target.value); setError('') }} maxLength={2500} placeholder="Text you want to remember" /></label>
        {source && <button type="button" className="button secondary" disabled={!answer.trim() || !source.includes(answer.trim())}
          onClick={() => setPrompt(source.replace(answer.trim(), '___'))}>Hide answer in line</button>}
        <label className="field">Prompt<textarea value={prompt} onChange={event => { setPrompt(event.target.value); setError('') }} maxLength={3000} placeholder="Question or line with a blank" /></label>
        <label className="field">Hint <span className="optional">(optional)</span><input value={hint} onChange={event => setHint(event.target.value)} maxLength={200} placeholder="A nudge shown when you ask for help" /></label>
        {error && <p className="error-message" role="alert">{error}</p>}
      </div>
      <footer className="modal-footer"><button className="button primary" type="submit"><Plus size={16} /> Save flashcard</button></footer>
    </form>
  </Modal>
}

type ReviewItem = { id: string; retry: boolean }
type Session = {
  key: string
  queue: ReviewItem[]
  index: number
  initialCount: number
  remembered: number
  deferred: string[]
  mode: StudyMode
  practice: boolean
  combo: number
  best: number
}

type CardDraft = { id: string; prompt: string; answer: string; hint: string }

const startOfToday = () => { const day = new Date(); day.setHours(0, 0, 0, 0); return day.getTime() }

export function Study({ cards, notes, subjects, initialNote, initialSubject, onUpdate, onRemove, onGenerate }: {
  cards: Flashcard[]; notes: Note[]; subjects: Subject[]; initialNote?: string; initialSubject?: string
  onUpdate: (card: Flashcard) => void; onRemove: (id: string) => void; onGenerate: (note?: string, subject?: string) => void
}) {
  const settings = useSettings()
  const notesById = new Map(notes.map(note => [note.id, note]))
  const available = cards.filter(card => notesById.has(card.noteId))
  const [subject, setSubject] = useState(initialSubject ?? '')
  const [note, setNote] = useState(initialNote ?? '')
  const [tab, setTab] = useState<'review' | 'cards'>('review')
  const [mode, setMode] = useState<StudyMode>('mixed')
  const [session, setSession] = useState<Session>()
  const [response, setResponse] = useState('')
  const [result, setResult] = useState<'checked' | 'revealed' | 'picked'>()
  const [picked, setPicked] = useState('')
  const [hintShown, setHintShown] = useState(false)
  const [removing, setRemoving] = useState<string>()
  const [draft, setDraft] = useState<CardDraft>()
  const prompt = useRef<HTMLParagraphElement>(null)
  const feedback = useRef<HTMLDivElement>(null)
  const selectedSubject = subjects.some(item => item.id === subject) ? subject : ''
  const subjectNames = new Map(subjects.map(item => [item.id, item.name]))
  const scopedNotes = notes.filter(item => !selectedSubject || item.subjectId === selectedSubject)
    .sort((a, b) => (subjectNames.get(a.subjectId) ?? '').localeCompare(subjectNames.get(b.subjectId) ?? '')
      || titleOf(a).localeCompare(titleOf(b)))
  const selectedNote = scopedNotes.some(item => item.id === note) ? note : ''
  const scopedIds = new Set(scopedNotes.map(item => item.id))
  const scoped = available.filter(card => scopedIds.has(card.noteId) && (!selectedNote || card.noteId === selectedNote))
  const due = scoped.filter(card => card.dueAt <= Date.now())
    .sort((a, b) => a.dueAt - b.dueAt || a.reviewedAt - b.reviewedAt)
  const missed = due.filter(card => card.reviewedAt > 0 && card.streak === 0)
  const reviewedToday = available.filter(card => card.reviewedAt >= startOfToday()).length
  const goal = Math.max(1, settings.dailyGoal)
  const item = session?.queue[session.index]
  const active = item && available.find(card => card.id === item.id)
  const question = useMemo(() => session && item && active
    ? buildQuestion(active, available, session.mode, session.key + ':' + session.index) : undefined,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [session?.key, session?.index, session?.mode, item?.id, active?.id])

  useEffect(() => {
    prompt.current?.focus({ preventScroll: true })
  }, [session?.index])

  useEffect(() => {
    if (result) feedback.current?.focus()
  }, [result])

  function reset() {
    setResponse('')
    setResult(undefined)
    setPicked('')
    setHintShown(false)
  }

  function start(ids: string[], practice = false) {
    reset()
    const order = settings.shuffle ? shuffled(ids) : ids
    setSession({ key: String(Date.now()), queue: order.map(id => ({ id, retry: false })), index: 0, initialCount: order.length, remembered: 0, deferred: [], mode, practice, combo: 0, best: 0 })
  }

  function grade(remembered: boolean) {
    if (!session || !item || !active) return
    if (!session.practice) onUpdate(gradeCard(active, remembered))
    reset()
    const combo = remembered ? session.combo + 1 : 0
    setSession({
      ...session,
      index: session.index + 1,
      remembered: session.remembered + Number(remembered),
      combo,
      best: Math.max(session.best, combo),
      queue: !remembered && !item.retry ? [...session.queue, { id: item.id, retry: true }] : session.queue,
      deferred: !remembered && item.retry ? [...session.deferred, item.id] : session.deferred,
    })
  }

  function edit(card: Flashcard) {
    setRemoving(undefined)
    setDraft({ id: card.id, prompt: card.prompt, answer: card.answer, hint: card.hint ?? '' })
  }

  const subjectOptions = [{ value: '', label: 'All subjects' }, ...subjects.map(entry => ({ value: entry.id, label: entry.name }))]
  const noteOptions = [{ value: '', label: 'All notes' }, ...scopedNotes.map(entry => ({ value: entry.id, label: titleOf(entry) }))]

  if (session) {
    const finished = !item || !active
    const currentNote = active && notesById.get(active.noteId)
    const verdict = result === 'checked' && active ? judge(response, active.answer) : undefined
    const type = question?.type
    const correctPick = question?.type === 'choice' ? picked === active?.answer.trim()
      : question?.type === 'truefalse' ? picked === String(question.truth) : false
    const progress = item?.retry
      ? 'Retry ' + (session.index - session.initialCount + 1) + ' of ' + (session.queue.length - session.initialCount)
      : 'Card ' + (session.index + 1) + ' of ' + session.initialCount
    const label = type === 'truefalse' ? 'True or false?' : type === 'choice' ? 'Choose the answer'
      : active?.kind === 'identify' ? 'Identify the term' : active?.kind === 'cloze' || active?.prompt.includes('___') ? 'Fill in the blank' : 'Answer'
    const percent = session.initialCount ? Math.round(session.remembered / Math.max(1, session.index) * 100) : 0

    return <section className="study-workspace" aria-labelledby="study-page-title">
      <header className="study-page-header">
        <h1 id="study-page-title">{finished ? 'Review results' : modeLabels[session.mode].label}</h1>
        {!finished && <button className="button secondary" onClick={() => setSession(undefined)}>End review</button>}
      </header>
      <div className="study-page-content study-shell">
        {finished ? <section className="study-results">
          <div className="result-ring" style={{ ['--p' as string]: percent }} role="img" aria-label={percent + ' percent remembered'}><strong>{percent}%</strong><span>remembered</span></div>
          <h3>{percent >= 80 ? 'Great session' : percent >= 50 ? 'Good progress' : 'Keep practicing'}</h3>
          <dl><div><dt>Remembered</dt><dd>{session.remembered}</dd></div><div><dt>Still to review</dt><dd>{session.deferred.length}</dd></div><div><dt>Best streak</dt><dd>{session.best}</dd></div></dl>
          {session.practice && <p className="help">This was practice, so your review schedule did not change.</p>}
        </section> : <section className="study-session">
          <div className="study-session-meta"><span>{currentNote && titleOf(currentNote)}</span><strong aria-live="polite">{progress}</strong></div>
          <progress className="scan-progress" aria-label={progress} max={session.queue.length} value={session.index + 1} />
          {session.combo >= 2 && <div className="combo-chip"><Flame size={15} /> {session.combo} in a row</div>}
          <div className={'study-card study-review-card kind-' + (type ?? 'type')} key={session.index}>
            <span className="study-kind">{label}</span>
            <p className="study-prompt" ref={prompt} tabIndex={-1}>{question?.type === 'truefalse' ? question.statement : active.prompt}</p>

            {question?.type === 'choice' && <div className="choice-list" role="group" aria-label="Answer choices">
              {question.choices.map((choice, i) => <button key={choice} type="button" disabled={Boolean(result)}
                className={'choice' + (result && choice === active.answer.trim() ? ' right' : '') + (result && picked === choice && choice !== active.answer.trim() ? ' wrong' : '')}
                onClick={() => { setPicked(choice); setResult('picked') }}>
                <kbd>{'ABCD'[i]}</kbd><span>{choice}</span>
                {result && choice === active.answer.trim() && <Check size={17} />}
                {result && picked === choice && choice !== active.answer.trim() && <X size={17} />}
              </button>)}
            </div>}

            {question?.type === 'truefalse' && <div className="tf-row" role="group" aria-label="True or false">
              {[true, false].map(value => <button key={String(value)} type="button" disabled={Boolean(result)}
                className={'tf-button' + (result && value === question.truth ? ' right' : '') + (result && picked === String(value) && value !== question.truth ? ' wrong' : '')}
                onClick={() => { setPicked(String(value)); setResult('picked') }}>{value ? <Check size={18} /> : <X size={18} />}{value ? 'True' : 'False'}</button>)}
            </div>}

            {result ? <div className="study-feedback" ref={feedback} tabIndex={-1} aria-live="polite">
              {result === 'picked' && <p className={'study-match' + (correctPick ? ' study-match-correct' : ' study-match-wrong')}>
                {correctPick ? 'Correct' : question?.type === 'truefalse' ? 'Not quite — this statement is ' + (question.truth ? 'true' : 'false') : 'Not quite'}</p>}
              {result === 'checked' && <>
                <p className={'study-match' + (verdict === 'exact' ? ' study-match-correct' : verdict === 'close' ? ' study-match-close' : '')}>
                  {verdict === 'exact' ? 'Answer matched' : verdict === 'close' ? 'Very close — check the spelling' : 'Compare your answer with the saved one'}</p>
                <div className="study-answer study-attempt"><span>Your answer</span>{response.trim()}</div>
              </>}
              {(result !== 'picked' || question?.type === 'truefalse' || !correctPick) && <div className="study-answer"><span>{question?.type === 'truefalse' ? 'Original' : 'Saved answer'}</span>
                {question?.type === 'truefalse' ? active.prompt.includes('___') ? active.prompt.replace('___', active.answer) : active.prompt + '  →  ' + active.answer : active.answer}</div>}
            </div> : (type === 'type' || type === 'flip') && <form id="study-answer-form" className="study-response feature-fields" onSubmit={event => {
              event.preventDefault()
              if (type === 'type' && response.trim()) setResult('checked')
            }}>
              {type === 'type' && <label className="field">Your answer
                <textarea value={response} onChange={event => setResponse(event.target.value)}
                  rows={2} maxLength={2500} autoComplete="off" spellCheck={false} />
              </label>}
              {type === 'flip' && <p className="help flip-help">Think of the answer, then reveal it.</p>}
              {settings.showHints && type === 'type' && (hintShown
                ? <p className="hint-line"><Lightbulb size={15} /> {hintFor(active)}</p>
                : <button type="button" className="hint-button" onClick={() => setHintShown(true)}><Lightbulb size={15} /> Show hint</button>)}
            </form>}
          </div>
        </section>}
      </div>
      <footer className="study-page-footer">
        {finished ? <>
          <button className="button secondary" onClick={() => setSession(undefined)}>Back to Study</button>
          {!!session.deferred.length && <button className="button primary" onClick={() => start(session.deferred, session.practice)}>Retry missed cards</button>}
        </> : result === 'picked' ? <>
          <button className="button primary wide-action" onClick={() => grade(correctPick)}>Continue</button>
        </> : result ? <>
          <button className="button secondary" onClick={() => grade(false)}><RotateCcw size={16} /> Review again</button>
          <button className={'button primary' + (verdict === 'exact' ? ' suggested' : '')} onClick={() => grade(true)}>Got it</button>
        </> : type === 'choice' || type === 'truefalse' ? <>
          <button className="button secondary" type="button" onClick={() => { setPicked('skip'); setResult('picked') }}>I don’t know</button>
        </> : <>
          <button className="button secondary" type="button" onClick={() => setResult('revealed')}>Reveal answer</button>
          {type === 'type' && <button className="button primary" type="submit" form="study-answer-form" disabled={!response.trim()}>Check answer</button>}
        </>}
      </footer>
    </section>
  }

  return <section className="study-workspace" aria-labelledby="study-page-title">
    <header className="study-page-header">
      <h1 id="study-page-title">Study</h1>
      <button className="button primary" disabled={!notes.length}
        onClick={() => onGenerate(selectedNote || undefined, selectedSubject || undefined)}><Sparkles size={16} /> Generate flashcards</button>
    </header>
    <div className="study-page-content study-shell">
      <div className="study-tabs" aria-label="Study view">
        <button className="button secondary" aria-pressed={tab === 'review'} onClick={() => setTab('review')}>Review</button>
        <button className="button secondary" aria-pressed={tab === 'cards'} onClick={() => setTab('cards')}>My Cards</button>
      </div>
      {notes.length > 0 && cards.length === 0 ? <section className="study-card study-empty">
        <Sparkles size={28} aria-hidden="true" />
        <h3>Make your first flashcards</h3>
        <ol className="study-empty-steps">
          <li>Pick one of your notes.</li>
          <li>Snapstack turns its key lines into cards.</li>
          <li>Quiz yourself by typing, choosing or flipping.</li>
        </ol>
        <button className="button primary" onClick={() => onGenerate()}><Sparkles size={16} /> Choose a note</button>
      </section> : notes.length ? <>
        <div className="study-filters">
          <div className="field">Subject
            <Select label="Subject" value={selectedSubject} options={subjectOptions} onChange={value => { setSubject(value); setNote(''); setDraft(undefined); setRemoving(undefined) }} />
          </div>
          <div className="field">Note
            <Select label="Note" value={selectedNote} options={noteOptions} onChange={value => { setNote(value); setDraft(undefined); setRemoving(undefined) }} />
          </div>
        </div>
        {tab === 'review' ? <>
          <section className="study-card study-goal" aria-label="Daily goal">
            <Target size={21} aria-hidden="true" />
            <div><strong>{Math.min(reviewedToday, goal)} of {goal} cards today</strong>
              <progress className="scan-progress" aria-label="Daily goal" max={goal} value={Math.min(reviewedToday, goal)} /></div>
          </section>
          <section className="study-card study-setup">
            <BookOpenCheck size={23} aria-hidden="true" />
            <div className="study-setup-copy">
              <h3>{due.length} {due.length === 1 ? 'card' : 'cards'} to review</h3>
              <p className="help">{due.length ? 'Choose how you want to be quizzed.' :
                scoped.length ? 'You’re caught up. You can still practice anytime.' : 'Generate flashcards from a note to start reviewing.'}</p>
            </div>
            {scoped.length > 0 && <div className="field study-mode">Study mode
              <Select label="Study mode" value={mode} onChange={setMode}
                options={(Object.keys(modeLabels) as StudyMode[]).map(key => ({ value: key, label: modeLabels[key].label, hint: modeLabels[key].hint }))} />
            </div>}
            {scoped.length > 0 && <div className="study-start-actions">
              {due.length > 0 && <button className="button primary" onClick={() => start(due.map(card => card.id))}>Start review</button>}
              {missed.length > 0 && <button className="button secondary" onClick={() => start(missed.map(card => card.id))}>
                Practice missed cards ({missed.length})
              </button>}
              <button className={'button ' + (due.length ? 'secondary' : 'primary')} onClick={() => start(scoped.map(card => card.id), true)}>Practice all {scoped.length}</button>
            </div>}
          </section>
        </> : <div className="study-groups">
          {scopedNotes.filter(entry => !selectedNote || entry.id === selectedNote).map(entry => {
            const selectedCards = scoped.filter(card => card.noteId === entry.id)
            if (!selectedCards.length) return null
            return <section key={entry.id} className="study-group">
              <p className="study-subject">{subjectNames.get(entry.subjectId)}</p>
              <h3>{titleOf(entry)}</h3>
              <ul className="feature-list">{selectedCards.map(card => <li key={card.id}>
                {draft?.id === card.id ? <form className="feature-fields study-card-form" onSubmit={event => {
                  event.preventDefault()
                  if (!draft.prompt.trim() || !draft.answer.trim()) return
                  const { hint: _old, ...rest } = card
                  onUpdate({ ...rest, prompt: draft.prompt.trim(), answer: draft.answer.trim(), ...(draft.hint.trim() ? { hint: draft.hint.trim() } : {}) })
                  setDraft(undefined)
                }}>
                  <label className="field">Prompt<textarea required autoFocus maxLength={3000} value={draft.prompt}
                    onChange={event => setDraft({ ...draft, prompt: event.target.value })} /></label>
                  <label className="field">Answer<textarea required maxLength={2500} value={draft.answer}
                    onChange={event => setDraft({ ...draft, answer: event.target.value })} /></label>
                  <label className="field">Hint <span className="optional">(optional)</span><input maxLength={200} value={draft.hint}
                    onChange={event => setDraft({ ...draft, hint: event.target.value })} /></label>
                  <div className="button-row">
                    <button className="button secondary" type="button" onClick={() => setDraft(undefined)}>Cancel</button>
                    <button className="button primary" type="submit" disabled={!draft.prompt.trim() || !draft.answer.trim()}>Save changes</button>
                  </div>
                </form> : <>
                  <div><span className={'kind-badge kind-' + (card.kind ?? 'basic')}>{kindLabels[card.kind ?? (card.prompt.includes('___') ? 'cloze' : 'basic')]}</span><strong>{card.prompt}</strong><small>{card.answer}</small></div>
                  {removing === card.id ? <div className="button-row">
                    <button className="button secondary" onClick={() => setRemoving(undefined)}>Cancel</button>
                    <button className="button danger" onClick={() => { onRemove(card.id); setRemoving(undefined) }}>Remove</button>
                  </div> : <div className="button-row">
                    <button className="button secondary study-edit" aria-label={'Edit flashcard: ' + card.prompt} onClick={() => edit(card)}>Edit</button>
                    <button className="icon-button" aria-label={'Remove flashcard: ' + card.prompt} onClick={() => { setDraft(undefined); setRemoving(card.id) }}><Trash2 size={16} /></button>
                  </div>}
                </>}
              </li>)}</ul>
            </section>
          })}
          {!scoped.length && <p className="help">No flashcards for this selection.</p>}
        </div>}
      </> : <section className="study-card study-setup">
        <BookOpenCheck size={24} aria-hidden="true" />
        <h3>No notes yet</h3>
        <p className="help">Create a note to start making flashcards.</p>
      </section>}
    </div>
  </section>
}
