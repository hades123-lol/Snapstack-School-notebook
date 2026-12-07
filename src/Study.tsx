import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpenCheck, CalendarCheck, Check, ChevronLeft, ChevronRight, Flame, Layers, Lightbulb, Plus, Sparkles, Trash2, X } from 'lucide-react'
import { id, titleOf, type Flashcard, type Note, type Subject } from './model'
import { Modal, Select } from './ui'
import { kindLabels } from './autoCards'
import { buildQuestion, hintFor, judge, modeLabels, shuffled, type StudyMode } from './quiz'
import { useSettings } from './settings'

const intervals = [1, 3, 7, 14, 30]
export type Rating = 'again' | 'hard' | 'good' | 'easy'
export const ratings: { id: Rating; label: string }[] = [
  { id: 'again', label: 'Again' }, { id: 'hard', label: 'Hard' }, { id: 'good', label: 'Good' }, { id: 'easy', label: 'Easy' },
]
const spacing = (streak: number) => intervals[Math.min(streak, intervals.length - 1)]
/** Days until the card returns for a rating; 0 means it comes back in this session. */
export function nextDays(card: Flashcard, rating: Rating): number {
  if (rating === 'again') return 0
  if (rating === 'hard') return Math.max(1, Math.round(spacing(card.streak) / 2))
  if (rating === 'good') return spacing(card.streak)
  return spacing(card.streak + 1)
}
export function intervalLabel(days: number): string {
  if (days <= 0) return 'Today'
  if (days === 1) return '1 day'
  if (days < 7) return days + ' days'
  if (days < 30) { const weeks = Math.round(days / 7); return weeks + (weeks === 1 ? ' week' : ' weeks') }
  const months = Math.round(days / 30)
  return months + (months === 1 ? ' month' : ' months')
}
export function gradeCard(card: Flashcard, rating: Rating | boolean, now = Date.now()): Flashcard {
  const r: Rating = typeof rating === 'boolean' ? (rating ? 'good' : 'again') : rating
  if (r === 'again') return { ...card, streak: 0, dueAt: now, reviewedAt: now }
  const days = nextDays(card, r)
  const streak = r === 'hard' ? card.streak : r === 'good' ? card.streak + 1 : card.streak + 2
  return { ...card, streak, dueAt: now + days * 86_400_000, reviewedAt: now }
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
  const upcoming = useMemo(() => {
    const today = startOfToday()
    const groups = new Map<number, number>()
    for (const card of scoped) {
      if (card.dueAt <= Date.now()) continue
      const day = Math.max(1, Math.round((new Date(card.dueAt).setHours(0, 0, 0, 0) - today) / 86_400_000))
      groups.set(day, (groups.get(day) ?? 0) + 1)
    }
    return [...groups.entries()].sort((a, b) => a[0] - b[0]).slice(0, 3)
      .map(([day, count]) => ({ label: day === 1 ? 'Tomorrow' : 'In ' + intervalLabel(day), count }))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoped.map(card => card.id + card.dueAt).join()])
  const decks = useMemo(() => {
    const byNote = new Map<string, Flashcard[]>()
    for (const card of available) byNote.set(card.noteId, [...(byNote.get(card.noteId) ?? []), card])
    return [...byNote.entries()].flatMap(([noteId, list]) => {
      const entry = notesById.get(noteId)
      if (!entry) return []
      return [{ note: entry, cards: list, due: list.filter(card => card.dueAt <= Date.now()), color: subjects.find(item => item.id === entry.subjectId)?.color }]
    }).sort((a, b) => b.due.length - a.due.length || titleOf(a.note).localeCompare(titleOf(b.note)))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available.map(card => card.id + card.dueAt).join(), notes.map(entry => entry.id + entry.title).join()])
  const reviewedToday = available.filter(card => card.reviewedAt >= startOfToday()).length
  const goal = Math.max(1, settings.dailyGoal)
  const item = session?.queue[session.index]
  const active = item && available.find(card => card.id === item.id)
  const question = useMemo(() => session && item && active
    ? buildQuestion(active, available, session.mode, session.key + ':' + session.index) : undefined,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [session?.key, session?.index, session?.mode, item?.id, active?.id])

  useEffect(() => {
    document.body.classList.toggle('in-review', !!session)
    return () => document.body.classList.remove('in-review')
  }, [session])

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

  function grade(rating: Rating | boolean) {
    if (!session || !item || !active) return
    const remembered = typeof rating === 'boolean' ? rating : rating !== 'again'
    if (!session.practice) onUpdate(gradeCard(active, rating))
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
      : active?.kind === 'identify' ? 'Identify the term' : active?.kind === 'cloze' || active?.prompt.includes('___') ? 'Fill in the blank' : 'Question'
    const percent = session.initialCount ? Math.round(session.remembered / Math.max(1, session.index) * 100) : 0

    return <section className="study-workspace" aria-labelledby="study-page-title">
      <header className="review-head">
        <button type="button" className="review-back" aria-label={finished ? 'Back to Study' : 'End review'} onClick={() => setSession(undefined)}><ChevronLeft size={21} /></button>
        <h1 id="study-page-title">{finished ? 'Review' : modeLabels[session.mode].label === 'Mixed quiz' ? 'Review' : modeLabels[session.mode].label}</h1>
        {!finished && <span className="review-count">{Math.min(session.index + 1, session.initialCount)} / {session.initialCount}</span>}
      </header>
      <div className="study-page-content study-shell">
        {finished ? <section className="study-results all-done">
          <span className="done-check"><Check size={34} /></span>
          <h2>All done</h2>
          <p className="done-sub">{session.initialCount} {session.initialCount === 1 ? 'card' : 'cards'} reviewed · {session.remembered} remembered</p>
          {upcoming.length > 0 && <>
            <p className="done-label">Coming up</p>
            <ul className="coming-up card-list" aria-label="Coming up">
              {upcoming.map(row => <li key={row.label}><span>{row.label}</span><b>{row.count} {row.count === 1 ? 'card' : 'cards'}</b></li>)}
            </ul></>}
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
              {settings.showHints && type === 'type' && (hintShown
                ? <p className="hint-line"><Lightbulb size={15} /> {hintFor(active)}</p>
                : <button type="button" className="hint-button" onClick={() => setHintShown(true)}><Lightbulb size={15} /> Show hint</button>)}
            </form>}
          </div>
        </section>}
      </div>
      <footer className="study-page-footer">
        {finished ? <>
          {!!session.deferred.length && <button className="button secondary" onClick={() => start(session.deferred, session.practice)}>Retry missed cards</button>}
          <button className="button primary" onClick={() => setSession(undefined)}>Done</button>
        </> : result === 'picked' ? <>
          <button className="button primary wide-action" onClick={() => grade(correctPick)}>Continue</button>
        </> : result && active ? <div className="rate-wrap"><div className="rate-row" role="group" aria-label="How well did you remember it?">
          {ratings.map(({ id: rate, label: text }) => <button key={rate} type="button"
            className={'rate rate-' + rate} onClick={() => grade(rate)}>
            <strong>{text}</strong><small>{rate === 'again' ? '1 min' : intervalLabel(nextDays(active, rate))}</small></button>)}
        </div><p className="rate-hint">Shows when you’ll see the card again</p></div> : type === 'choice' || type === 'truefalse' ? <>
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
      {tab === 'cards' && <button type="button" className="review-back" aria-label="Back to Study" onClick={() => setTab('review')}><ChevronLeft size={21} /></button>}
      <h1 id="study-page-title">{tab === 'cards' ? 'My cards' : 'Study'}</h1>
    </header>
    <div className="study-page-content study-shell">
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
        {tab === 'cards' && <div className="study-filters">
          <div className="field">Subject
            <Select label="Subject" value={selectedSubject} options={subjectOptions} onChange={value => { setSubject(value); setNote(''); setDraft(undefined); setRemoving(undefined) }} />
          </div>
          <div className="field">Note
            <Select label="Note" value={selectedNote} options={noteOptions} onChange={value => { setNote(value); setDraft(undefined); setRemoving(undefined) }} />
          </div>
        </div>}
        {tab === 'review' ? <>
          {due.length > 0
            ? <section className="study-card due-card">
              <span className="due-label">Due today</span>
              <p className="due-line"><strong className="due-count">{due.length}</strong> <span>{due.length === 1 ? 'card' : 'cards'}</span></p>
              <progress className="scan-progress" aria-label="Daily goal" max={goal} value={Math.min(reviewedToday, goal)} />
              <small className="due-goal">{Math.min(reviewedToday, goal)} of {goal} today</small>
              <button className="button primary" onClick={() => start(due.map(card => card.id))}>Start review</button>
            </section>
            : <section className="study-card due-card done">
              <CalendarCheck size={30} aria-hidden="true" />
              <strong className="due-title">All done for today</strong>
              {upcoming.length > 0 ? <ul className="coming-up" aria-label="Coming up">
                <li className="coming-title">Coming up</li>
                {upcoming.map(row => <li key={row.label}><span>{row.label}</span><b>{row.count} {row.count === 1 ? 'card' : 'cards'}</b></li>)}
              </ul> : <p>Nothing else is scheduled.</p>}
            </section>}
          <p className="group-label">Decks</p>
          <ul className="deck-list">
            {decks.map(deck => <li key={deck.note.id}>
              <button type="button" onClick={() => deck.due.length ? start(deck.due.map(card => card.id)) : start(deck.cards.map(card => card.id), true)}>
                <span className={'deck-dot subject-' + (deck.color ?? 'purple')}><i className="subject-dot" /></span>
                <span className="deck-text"><strong>{titleOf(deck.note)}</strong><small>{deck.cards.length} {deck.cards.length === 1 ? 'card' : 'cards'}{deck.due.length ? ' · ' + deck.due.length + ' due' : ''}</small></span>
                <ChevronRight size={18} aria-hidden="true" />
              </button></li>)}
          </ul>
          <ul className="deck-list actions">
            <li><button type="button" onClick={() => onGenerate()}>
              <span className="deck-tile hot"><Sparkles size={19} /></span>
              <span className="deck-text"><strong>Make cards from a note</strong><small>Pick a note, we do the rest</small></span><ChevronRight size={18} aria-hidden="true" /></button></li>
            <li><button type="button" onClick={() => setTab('cards')}>
              <span className="deck-tile"><Layers size={19} /></span>
              <span className="deck-text"><strong>My cards</strong><small>Edit or remove cards</small></span><ChevronRight size={18} aria-hidden="true" /></button></li>
          </ul>
          {scoped.length > 0 && <div className="study-quiz-style">
            <span>Quiz style</span>
            <Select compact label="Quiz style" value={mode} onChange={setMode}
              options={(Object.keys(modeLabels) as StudyMode[]).map(key => ({ value: key, label: modeLabels[key].label, hint: modeLabels[key].hint }))} />
          </div>}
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
