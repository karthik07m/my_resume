'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Bricolage_Grotesque } from 'next/font/google'
import resume from '@/data/resume.json'
import { useEmail } from '@/lib/email'
import { setView } from '@/lib/view'
import { toMonths } from '@/lib/years'
import { useLenis } from '@/components/SmoothScroll'
import AnimeAsk from './AnimeAsk'

// The plain résumé, read straight from resume.json so it never drifts from the anime site.
// Paper and ink bands in turn, a numbered label over each section, very large display headings,
// experience told one chapter at a time on a year rail, and a project index you move through.
// No three.js and no sound: the motion is CSS (keyframes and scroll-driven reveals, see globals.css).
const display = Bricolage_Grotesque({ subsets: ['latin'], variable: '--font-display' })

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? ''
const year = (s: string) => s.split(' ')[1]
const SHOWN = 5

type Job = (typeof resume.experience)[number]
type Edu = (typeof resume.education)[number]

// Same figures as the anime hero: "7+" is the résumé's own claim, not computed from dates.
const STATS = [
    { val: '7+', label: 'years with Appian' },
    { val: `${resume.experience.filter((e) => e.client).length}`, label: 'enterprise clients' },
    { val: '18→26', label: 'Appian versions' },
]
const appianCert = resume.certifications.find((c) => c.includes('Appian'))
// The Appian project leads for Appian roles; the rest keep their order.
const projects = [...resume.projects].sort((a, b) => Number(b.name.includes('Appian')) - Number(a.name.includes('Appian')))

// Chapters, oldest first. A degree that explains a break between two jobs becomes a chapter of its own,
// so the gap reads as study, not silence.
type Chapter = { key: string; start: number; end: number; label: string } & ({ kind: 'job'; job: Job } | { kind: 'study'; edu: Edu })
const NOW = toMonths('Present')
const CHAPTERS: Chapter[] = (() => {
    const jobs = [...resume.experience].reverse()
    const out: Chapter[] = []
    jobs.forEach((job, i) => {
        const prev = jobs[i - 1]
        if (prev && toMonths(job.start) - toMonths(prev.end) >= 4) {
            const [from, to] = [Number(year(prev.end)), Number(year(job.start))]
            const edu = resume.education.find((e) => {
                const [a, b] = e.period.split(' to ').map(Number)
                return a >= from && b <= to
            })
            if (edu) out.push({ key: edu.degree, kind: 'study', edu, start: toMonths(prev.end), end: toMonths(job.start), label: edu.degree.split(' ')[0] })
        }
        out.push({ key: job.company + job.start, kind: 'job', job, start: toMonths(job.start), end: toMonths(job.end), label: job.company.replace(/ (Inc|Limited|Technologies)$/, '') })
    })
    return out
})()
const RAIL_START = CHAPTERS[0].start
const pos = (m: number) => ((m - RAIL_START) / (NOW - RAIL_START)) * 100
const FIRST_YEAR = Number(year(resume.experience.at(-1)!.start))
// The rail is drawn only in the browser: "now" moves every month, and the prerendered HTML is from build day.
const noSubscribe = () => () => {}

const SECTIONS = [
    { id: 'skills', name: 'Skills' },
    { id: 'experience', name: 'Experience' },
    { id: 'projects', name: 'Projects' },
    { id: 'education', name: 'Education' },
    { id: 'contact', name: 'Contact' },
]

// A hanko, the red name seal stamped on Japanese documents: the one nod to the other version.
// The turbulence filter roughens the edge and eats into the fill the way real ink does.
function Seal({ className = '' }: { className?: string }) {
    return (
        <svg viewBox="0 0 100 100" className={`-rotate-6 shrink-0 ${className}`} aria-hidden>
            <defs>
                <filter id="ink" x="-10%" y="-10%" width="120%" height="120%">
                    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" />
                    <feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.6 1.75" />
                    <feComposite in="SourceGraphic" operator="in" />
                </filter>
            </defs>
            <g filter="url(#ink)" fill="#c8361f">
                <path d="M14 8 Q50 4 88 9 Q94 50 90 89 Q50 95 11 90 Q6 50 14 8 Z M21 16 Q20 50 19 82 Q50 86 82 83 Q85 50 82 16 Q50 13 21 16 Z" fillRule="evenodd" />
                <text x="50" y="47" textAnchor="middle" fontSize="30" fontWeight="800" fontFamily="var(--font-display), sans-serif">M</text>
                <text x="50" y="77" textAnchor="middle" fontSize="30" fontWeight="800" fontFamily="var(--font-display), sans-serif">K</text>
            </g>
        </svg>
    )
}

// "02 / Experience" on the left, a short note on the right, a hairline under both.
function Kicker({ n, label, aside, dark }: { n: string; label: string; aside?: string; dark?: boolean }) {
    return (
        <div className={`flex items-baseline justify-between gap-4 pb-4 border-b font-mono text-[11px] uppercase tracking-[0.18em] ${dark ? 'border-white/15 text-white/55' : 'border-[#141311]/15 text-[#141311]/55'}`}>
            <span><span className="text-[#c8361f]">{n}</span> / {label}</span>
            {aside && <span className="text-right">{aside}</span>}
        </div>
    )
}

// Two lines of very large type, the second one muted. Each line rises out of its own mask as it scrolls in.
function BigTitle({ a, b, dark, as: Tag = 'h2' }: { a: string; b: string; dark?: boolean; as?: 'h1' | 'h2' }) {
    return (
        <Tag className="lines font-[family-name:var(--font-display)] font-extrabold uppercase leading-[0.9] tracking-[-0.02em] text-[clamp(2.6rem,8vw,6.5rem)]">
            <span className="block overflow-hidden pb-[0.06em]"><span className="block">{a}</span></span>
            <span className="block overflow-hidden pb-[0.06em]"><span className={`block ${dark ? 'text-white/40' : 'text-[#141311]/35'}`}>{b}</span></span>
        </Tag>
    )
}

function useActiveSection() {
    const [active, setActive] = useState<string | null>(null)
    useEffect(() => {
        const io = new IntersectionObserver(
            (entries) => entries.forEach((e) => { if (e.isIntersecting) setActive(e.target.id) }),
            { rootMargin: '-40% 0px -55% 0px' },
        )
        for (const id of ['top', ...SECTIONS.map((s) => s.id)]) {
            const el = document.getElementById(id)
            if (el) io.observe(el)
        }
        return () => io.disconnect()
    }, [])
    return active
}

function Header({ active }: { active: string | null }) {
    const lenisRef = useLenis()
    const navRef = useRef<HTMLUListElement>(null)

    // The dark pill slides to the section you are reading. Measured on the DOM, so nothing re-renders.
    useEffect(() => {
        const ul = navRef.current
        if (!ul) return
        // Measure the <li>: it is positioned against the bar, where the <a> inside it is not.
        const li = ul.querySelector<HTMLElement>(`a[href="#${active}"]`)?.parentElement
        ul.style.setProperty('--o', li ? '1' : '0')
        if (li) {
            ul.style.setProperty('--x', `${li.offsetLeft}px`)
            ul.style.setProperty('--w', `${li.offsetWidth}px`)
        }
    }, [active])

    const go = (e: React.MouseEvent<HTMLAnchorElement>, id: string) => {
        e.preventDefault()
        if (lenisRef.current) lenisRef.current.scrollTo(`#${id}`)
        else document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
    }

    return (
        <header className="sticky top-0 z-40 bg-[#f3efe6]/85 backdrop-blur-md border-b border-[#141311]/10 print:hidden">
            <div className="mx-auto max-w-[1240px] px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
                <a href="#top" onClick={(e) => go(e, 'top')} className="flex items-center gap-2.5 shrink-0">
                    <Seal className="w-8 h-8" />
                    <span className="font-[family-name:var(--font-display)] font-extrabold uppercase leading-[0.95] text-[13px]">
                        Mani Karthik<span className="text-[#c8361f]">.</span><br /><span className="text-[#141311]/50">Bollimuntha</span>
                    </span>
                </a>
                <ul ref={navRef} className="relative hidden md:flex items-center p-1 rounded-full border border-[#141311]/15 bg-white/50">
                    <li aria-hidden className="absolute top-1 bottom-1 left-0 w-[var(--w,0px)] translate-x-[var(--x,0px)] opacity-[var(--o,0)] rounded-full bg-[#141311] transition-[transform,width,opacity] duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)]" />
                    {SECTIONS.map((s) => (
                        <li key={s.id} className="relative">
                            <a
                                href={`#${s.id}`}
                                onClick={(e) => go(e, s.id)}
                                aria-current={active === s.id ? 'true' : undefined}
                                className={`block px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] transition-colors duration-300 ${active === s.id ? 'text-[#f3efe6]' : 'text-[#141311]/60 hover:text-[#141311]'}`}
                            >
                                {s.name}
                            </a>
                        </li>
                    ))}
                </ul>
                <div className="flex items-center gap-3 sm:gap-5 shrink-0">
                    <button type="button" onClick={() => setView('anime')} className="hidden sm:block font-mono text-[11px] uppercase tracking-[0.14em] text-[#141311]/55 hover:text-[#c8361f] transition-colors">
                        Anime version
                    </button>
                    <a href={`${base}/${resume.resumeFile}`} target="_blank" rel="noopener noreferrer" className="group inline-flex items-center gap-2 pl-4 pr-3 py-2 rounded-full bg-[#c8361f] text-white text-sm font-semibold hover:bg-[#141311] transition-colors">
                        Résumé PDF <span className="inline-block transition-transform group-hover:translate-y-0.5">↓</span>
                    </a>
                </div>
            </div>
        </header>
    )
}

function Hero() {
    const email = useEmail()
    const links = [
        email && { label: 'Email', href: `mailto:${email}` },
        { label: 'LinkedIn', href: resume.links.linkedin },
        { label: 'GitHub', href: resume.links.github },
    ].filter(Boolean) as { label: string; href: string }[]
    const [first, ...rest] = resume.name.split(' ')

    return (
        <section id="top" className="mx-auto max-w-[1240px] px-4 sm:px-8 pt-10 sm:pt-16 pb-16 sm:pb-24">
            <div className="hero-in [--d:0ms]"><Kicker n="00" label={resume.title} aside={resume.location} /></div>
            <div className="mt-10 sm:mt-14 flex items-start justify-between gap-6">
                <h1 className="font-[family-name:var(--font-display)] font-extrabold uppercase leading-[0.88] tracking-[-0.03em] text-[clamp(3rem,11vw,9.5rem)]">
                    <span className="block overflow-hidden pb-[0.05em]"><span className="hero-line block [--d:120ms]">{first} {rest[0]}</span></span>
                    <span className="block overflow-hidden pb-[0.05em]"><span className="hero-line block [--d:240ms] text-[#141311]/30">{rest.slice(1).join(' ')}<span className="text-[#c8361f]">.</span></span></span>
                </h1>
                <Seal className="hero-in [--d:500ms] hidden sm:block w-20 h-20 lg:w-28 lg:h-28 mt-2" />
            </div>

            <div className="mt-12 sm:mt-16 grid lg:grid-cols-[1.25fr_1fr] gap-10 lg:gap-16 items-end">
                <div className="hero-in [--d:420ms]">
                    <p className="text-xl sm:text-2xl leading-snug text-[#141311]/85 max-w-[36ch]">{resume.tagline}</p>
                    {appianCert && (
                        <p className="mt-6 inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-[#c8361f]/40 bg-[#c8361f]/[0.07] text-sm font-semibold">
                            <span className="grid place-items-center w-5 h-5 rounded-full bg-[#c8361f] text-white text-[11px]" aria-hidden>✓</span>
                            {appianCert}
                        </p>
                    )}
                </div>
                <div className="hero-in [--d:540ms]">
                    <dl className="grid grid-cols-3 border-y border-[#141311]/15 divide-x divide-[#141311]/15">
                        {STATS.map((s) => (
                            <div key={s.label} className="py-5 px-3 first:pl-0">
                                <dt className="sr-only">{s.label}</dt>
                                <dd className="font-[family-name:var(--font-display)] font-extrabold text-3xl sm:text-4xl leading-none">{s.val}</dd>
                                <dd className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#141311]/55">{s.label}</dd>
                            </div>
                        ))}
                    </dl>
                    <ul className="mt-6 flex flex-wrap gap-2">
                        {links.map((l) => (
                            <li key={l.label}>
                                <a href={l.href} target={l.href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className="group inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#141311]/20 text-sm hover:bg-[#141311] hover:text-[#f3efe6] hover:border-[#141311] transition-colors">
                                    {l.label} <span className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5">↗</span>
                                </a>
                            </li>
                        ))}
                        <li>
                            <a href={`${base}/${resume.resumeDocx}`} download className="inline-flex items-center gap-2 px-4 py-2 rounded-full border border-[#141311]/20 text-sm hover:bg-[#141311] hover:text-[#f3efe6] hover:border-[#141311] transition-colors print:hidden">
                                .docx ↓
                            </a>
                        </li>
                    </ul>
                </div>
            </div>
        </section>
    )
}

function Skills() {
    return (
        <section id="skills" className="ink bg-[#141311] text-[#f3efe6]">
            <div className="mx-auto max-w-[1240px] px-4 sm:px-8 py-20 sm:py-28">
                <Kicker n="01" label="Skills" aside="Appian first" dark />
                <div className="mt-12 sm:mt-16"><BigTitle a="What I" b="work with." dark /></div>
                <div className="mt-14 grid md:grid-cols-2 gap-px bg-white/10 border border-white/10">
                    {resume.skills.map((s, i) => (
                        <div key={s.group} className="reveal group bg-[#141311] p-6 sm:p-8 hover:bg-[#1c1b18] transition-colors">
                            <div className="flex items-baseline justify-between">
                                <h3 className="font-[family-name:var(--font-display)] font-bold text-2xl sm:text-3xl">{s.group}</h3>
                                <span className="font-mono text-xs text-white/35 group-hover:text-[#e0553d] transition-colors">0{i + 1}</span>
                            </div>
                            <ul className="mt-5 flex flex-wrap gap-2">
                                {s.items.map((it) => (
                                    <li key={it} className="px-3 py-1 rounded-full border border-white/15 text-[13px] text-white/80 hover:border-[#e0553d] hover:text-white transition-colors">{it}</li>
                                ))}
                            </ul>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    )
}

function JobBody({ job }: { job: Job }) {
    const [open, setOpen] = useState(false)
    const more = job.bullets.length - SHOWN
    return (
        <>
            <ul className="space-y-3 text-[15px] sm:text-base leading-relaxed text-[#141311]/85">
                {job.bullets.map((b, i) => (
                    <li key={b} className={`flex gap-3 ${i >= SHOWN && !open ? 'hidden print:flex' : ''}`}>
                        <span className="mt-[0.7em] h-px w-3 shrink-0 bg-[#c8361f]" aria-hidden />
                        {b}
                    </li>
                ))}
            </ul>
            {more > 0 && (
                <button type="button" onClick={() => setOpen(!open)} className="mt-4 font-mono text-xs uppercase tracking-[0.14em] text-[#c8361f] hover:underline underline-offset-4 print:hidden">
                    {open ? '− Show less' : `+ ${more} more`}
                </button>
            )}
            {job.award && (
                <p className="mt-6 flex gap-3 rounded-2xl bg-[#c8361f]/[0.07] px-5 py-4 text-[15px] leading-relaxed">
                    <span className="text-[#c8361f]" aria-hidden>★</span>
                    <span><span className="font-semibold">Recognition.</span> {job.award}</span>
                </p>
            )}
            <ul className="mt-6 flex flex-wrap gap-2">
                {job.stack.split(', ').map((t) => (
                    <li key={t} className="px-3 py-1 rounded-full border border-[#141311]/20 font-mono text-[11px] text-[#141311]/70">{t}</li>
                ))}
            </ul>
        </>
    )
}

function ChapterView({ c, dir }: { c: Chapter; dir: number }) {
    const current = c.kind === 'job' && c.job.end === 'Present'
    return (
        <div className="relative">
            {/* The start year, huge and faint behind the chapter. */}
            <span className="ghost-year pointer-events-none select-none absolute -bottom-6 left-0 font-[family-name:var(--font-display)] font-extrabold text-[clamp(7rem,22vw,17rem)] leading-none text-[#141311]/[0.05] print:hidden" aria-hidden>
                {Math.floor(c.start / 12)}
            </span>
            <div className={`relative grid lg:grid-cols-[0.9fr_1.1fr] gap-8 lg:gap-16 ${dir < 0 ? 'chapter-prev' : 'chapter-next'}`}>
                {c.kind === 'job' ? (
                    <>
                        <div>
                            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#141311]/55">{c.job.company} · {c.job.location}</p>
                            <h3 className="mt-4 font-[family-name:var(--font-display)] font-extrabold uppercase leading-[0.92] tracking-[-0.02em] text-[clamp(2.2rem,5vw,4rem)]">{c.job.role}</h3>
                            <p className="mt-4 flex flex-wrap items-center gap-3 font-mono text-xs uppercase tracking-[0.14em] text-[#141311]/60">
                                {c.job.start} – {c.job.end}
                                {current && <span className="px-2 py-0.5 rounded-full bg-[#c8361f] text-white text-[10px]">Current</span>}
                            </p>
                            {c.job.client && (
                                <p className="mt-6 border-l-2 border-[#c8361f] pl-4 text-[15px] leading-relaxed">
                                    <span className="font-semibold">Client:</span> {c.job.client}
                                </p>
                            )}
                        </div>
                        <div><JobBody job={c.job} /></div>
                    </>
                ) : (
                    <>
                        <div>
                            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#141311]/55">Full-time study</p>
                            <h3 className="mt-4 font-[family-name:var(--font-display)] font-extrabold uppercase leading-[0.92] tracking-[-0.02em] text-[clamp(2.2rem,5vw,4rem)]">{c.edu.degree}</h3>
                            <p className="mt-4 font-mono text-xs uppercase tracking-[0.14em] text-[#141311]/60">{c.edu.period.replace(' to ', ' – ')}</p>
                        </div>
                        <div className="text-lg leading-relaxed text-[#141311]/80">
                            <p>{c.edu.school}{c.edu.note && ` · ${c.edu.note}`}</p>
                        </div>
                    </>
                )}
            </div>
        </div>
    )
}

function Experience() {
    const [[idx, dir], set] = useState<[number, number]>([CHAPTERS.length - 1, 1])
    const go = (to: number) => {
        const n = Math.max(0, Math.min(CHAPTERS.length - 1, to))
        if (n !== idx) set([n, n > idx ? 1 : -1])
    }
    const c = CHAPTERS[idx]
    const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false)
    const ticks = inBrowser ? Array.from({ length: new Date().getFullYear() - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i) : []

    return (
        <section id="experience" className="mx-auto max-w-[1240px] px-4 sm:px-8 py-20 sm:py-28">
            <Kicker n="02" label="Experience" aside={`${year(resume.experience.at(-1)!.start)} – now`} />
            <div className="mt-12 sm:mt-16 flex flex-wrap items-end justify-between gap-6">
                <BigTitle a="Where I've" b="worked." />
                <p className="max-w-[30ch] text-[#141311]/60 print:hidden">One chapter at a time. Pick one on the timeline below, or use the arrow keys.</p>
            </div>

            {/* Screen: one chapter. Print: every job, in order. */}
            <div
                className="mt-14 sm:mt-20 lg:min-h-[28rem] outline-none print:hidden"
                tabIndex={0}
                aria-live="polite"
                onKeyDown={(e) => {
                    if (e.key === 'ArrowLeft') go(idx - 1)
                    if (e.key === 'ArrowRight') go(idx + 1)
                }}
            >
                <ChapterView key={c.key} c={c} dir={dir} />
            </div>
            <div className="hidden print:block mt-10 space-y-10">
                {resume.experience.map((job) => (
                    <div key={job.company + job.start}>
                        <p className="font-semibold">{job.role}, {job.company} · {job.start} – {job.end}</p>
                        {job.client && <p className="text-sm">Client: {job.client}</p>}
                        <div className="mt-2"><JobBody job={job} /></div>
                    </div>
                ))}
            </div>

            {/* The year rail: every chapter as a segment, the current one filled. */}
            <div className="mt-14 flex items-center gap-4 sm:gap-6 print:hidden">
                <span className="font-mono text-xs text-[#141311]/55 shrink-0 whitespace-nowrap">{String(idx + 1).padStart(2, '0')} / {String(CHAPTERS.length).padStart(2, '0')}</span>
                <div className="relative flex-1 h-16">
                    <span className="absolute left-0 right-0 top-8 h-px bg-[#141311]/15" aria-hidden />
                    {inBrowser && <span className="absolute left-0 top-8 h-px bg-[#141311] transition-[width] duration-700 ease-[cubic-bezier(0.2,0.8,0.2,1)]" style={{ width: `${pos(c.end)}%` }} aria-hidden />}
                    {inBrowser && CHAPTERS.map((ch, i) => {
                        const on = i === idx
                        return (
                            <button
                                key={ch.key}
                                type="button"
                                onClick={() => go(i)}
                                aria-label={`${ch.label}, ${Math.floor(ch.start / 12)}`}
                                aria-pressed={on}
                                className="group absolute top-0 h-16"
                                style={{ left: `${pos(ch.start)}%`, width: `max(10px, ${pos(ch.end) - pos(ch.start)}%)` }}
                            >
                                <span className={`absolute left-0 bottom-[calc(50%+8px)] whitespace-nowrap font-mono text-[10px] uppercase tracking-[0.12em] transition-all duration-300 ${on ? 'opacity-100 translate-y-0 text-[#c8361f]' : 'opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 text-[#141311]/60'}`}>
                                    {ch.label}
                                </span>
                                <span className={`absolute left-0 right-0 top-[29px] h-[7px] rounded-full transition-colors ${ch.kind === 'study' ? 'border border-dashed border-[#141311]/40' : ''} ${on ? 'bg-[#c8361f]' : ch.kind === 'study' ? 'bg-transparent group-hover:bg-[#141311]/20' : 'bg-[#141311]/25 group-hover:bg-[#141311]/60'}`} />
                            </button>
                        )
                    })}
                    {ticks.map((y, i) => (
                        <span key={y} className={`absolute top-11 -translate-x-1/2 font-mono text-[10px] text-[#141311]/45 ${i % 2 ? 'hidden sm:block' : ''}`} style={{ left: `${pos(y * 12)}%` }}>
                            {y}
                        </span>
                    ))}
                </div>
                <div className="flex gap-2 shrink-0">
                    <button type="button" onClick={() => go(idx - 1)} disabled={idx === 0} aria-label="Previous chapter" className="grid place-items-center w-11 h-11 rounded-full border border-[#141311]/25 hover:bg-[#141311] hover:text-[#f3efe6] disabled:opacity-30 disabled:pointer-events-none transition-colors">←</button>
                    <button type="button" onClick={() => go(idx + 1)} disabled={idx === CHAPTERS.length - 1} aria-label="Next chapter" className="grid place-items-center w-11 h-11 rounded-full border border-[#141311]/25 hover:bg-[#141311] hover:text-[#f3efe6] disabled:opacity-30 disabled:pointer-events-none transition-colors">→</button>
                </div>
            </div>
        </section>
    )
}

function Projects() {
    const [sel, setSel] = useState(0)
    const p = projects[sel]
    return (
        <section id="projects" className="mx-auto max-w-[1240px] px-4 sm:px-8 pb-20 sm:pb-28">
            <div className="ink rounded-[28px] bg-[#141311] text-[#f3efe6] px-5 sm:px-12 py-14 sm:py-20 overflow-hidden">
                <Kicker n="03" label="Side projects" aside="Built on my own time" dark />
                <div className="mt-12 sm:mt-16"><BigTitle a="Things I" b="built." dark /></div>

                <div className="mt-14 grid lg:grid-cols-[1.1fr_0.9fr] gap-12 lg:gap-16">
                    <div key={p.name} className="project-in min-h-[20rem]">
                        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-white/50">{p.kind} · {p.year}</p>
                        <h3 className="mt-4 font-[family-name:var(--font-display)] font-extrabold uppercase leading-[0.92] tracking-[-0.02em] text-[clamp(2.4rem,5.5vw,4.5rem)]">{p.name}</h3>
                        <p className="mt-6 text-lg leading-relaxed text-white/75 max-w-[48ch]">{p.description}</p>
                        <a href={p.url} target="_blank" rel="noopener noreferrer" className="group mt-8 inline-flex items-center gap-3 px-5 py-3 rounded-full bg-[#f3efe6] text-[#141311] text-sm font-semibold hover:bg-[#c8361f] hover:text-white transition-colors">
                            {p.linkLabel} <span className="transition-transform group-hover:translate-x-1">→</span>
                        </a>
                    </div>
                    <div>
                        <div className="flex justify-between font-mono text-[11px] uppercase tracking-[0.16em] text-white/45 pb-3 border-b border-white/15">
                            <span>Index</span><span>{String(sel + 1).padStart(2, '0')} / {String(projects.length).padStart(2, '0')}</span>
                        </div>
                        <ul>
                            {projects.map((q, i) => (
                                <li key={q.name}>
                                    <button
                                        type="button"
                                        onMouseEnter={() => setSel(i)}
                                        onFocus={() => setSel(i)}
                                        onClick={() => setSel(i)}
                                        aria-pressed={i === sel}
                                        className="group w-full flex items-center gap-4 py-4 border-b border-white/10 text-left"
                                    >
                                        <span className={`font-mono text-xs transition-colors ${i === sel ? 'text-[#e0553d]' : 'text-white/35'}`}>0{i + 1}</span>
                                        <span className={`flex-1 text-lg transition-all duration-300 ${i === sel ? 'text-white translate-x-1' : 'text-white/55 group-hover:text-white/80'}`}>{q.name}</span>
                                        <span className="font-mono text-xs text-white/35">{q.year}</span>
                                        <span className={`h-px bg-[#e0553d] transition-all duration-500 ${i === sel ? 'w-8' : 'w-0'}`} aria-hidden />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </div>
                </div>
            </div>
        </section>
    )
}

function Education() {
    return (
        <section id="education" className="mx-auto max-w-[1240px] px-4 sm:px-8 pb-20 sm:pb-28">
            <Kicker n="04" label="Education" aside="Degrees and certificates" />
            <div className="mt-12 sm:mt-16"><BigTitle a="School &" b="certificates." /></div>
            <div className="mt-14 grid md:grid-cols-2 gap-5">
                {resume.education.map((e) => (
                    <div key={e.degree} className="reveal rounded-3xl border border-[#141311]/15 p-7 hover:border-[#141311]/40 transition-colors">
                        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#141311]/55">{e.period.replace(' to ', ' – ')}</p>
                        <h3 className="mt-3 font-[family-name:var(--font-display)] font-bold text-2xl">{e.degree}</h3>
                        <p className="mt-1 text-[#141311]/65">{e.school}{e.note && ` · ${e.note}`}</p>
                    </div>
                ))}
                {resume.certifications.map((c) => (
                    <div key={c} className="reveal rounded-3xl bg-[#c8361f]/[0.07] border border-[#c8361f]/25 p-7">
                        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#c8361f]">Certification</p>
                        <h3 className="mt-3 font-[family-name:var(--font-display)] font-bold text-2xl">{c}</h3>
                    </div>
                ))}
            </div>
        </section>
    )
}

function Contact() {
    const email = useEmail()
    return (
        <section id="contact" className="ink bg-[#141311] text-[#f3efe6]">
            <div className="mx-auto max-w-[1240px] px-4 sm:px-8 pt-20 sm:pt-28 pb-10">
                <Kicker n="05" label="Contact" aside={resume.location} dark />
                <div className="mt-12 sm:mt-16 grid lg:grid-cols-[1fr_auto] gap-10 items-end">
                    <BigTitle a="Let's" b="talk." dark />
                    <div className="space-y-3 lg:text-right">
                        <p className="text-white/60">Email or LinkedIn is the quickest way to reach me.</p>
                        {email && <a href={`mailto:${email}`} className="block font-[family-name:var(--font-display)] font-bold text-2xl sm:text-3xl hover:text-[#e0553d] transition-colors break-all">{email}</a>}
                        <div className="flex flex-wrap gap-2 lg:justify-end pt-2">
                            <a href={resume.links.linkedin} target="_blank" rel="noopener noreferrer" className="px-4 py-2 rounded-full border border-white/20 text-sm hover:bg-[#f3efe6] hover:text-[#141311] transition-colors">LinkedIn ↗</a>
                            <a href={resume.links.github} target="_blank" rel="noopener noreferrer" className="px-4 py-2 rounded-full border border-white/20 text-sm hover:bg-[#f3efe6] hover:text-[#141311] transition-colors">GitHub ↗</a>
                            <a href={`${base}/${resume.resumeFile}`} target="_blank" rel="noopener noreferrer" className="px-4 py-2 rounded-full bg-[#c8361f] text-sm font-semibold hover:bg-[#e0452c] transition-colors">Résumé PDF ↓</a>
                        </div>
                    </div>
                </div>
                <footer className="mt-24 pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 font-mono text-[11px] uppercase tracking-[0.14em] text-white/40 print:hidden">
                    <span>I built this site myself with Next.js.</span>
                    <button type="button" onClick={() => setView('anime')} className="hover:text-[#e0553d] transition-colors">アニメ版 · Switch to the anime version →</button>
                </footer>
            </div>
        </section>
    )
}

export default function ProResume() {
    const active = useActiveSection()
    return (
        <div className={`${display.variable} pro-view min-h-screen bg-[#f3efe6] text-[#141311] [color-scheme:light] selection:bg-[#c8361f] selection:text-white`}>
            <AnimeAsk />
            <Header active={active} />
            <main>
                <Hero />
                <Skills />
                <Experience />
                <Projects />
                <Education />
                <Contact />
            </main>
        </div>
    )
}
