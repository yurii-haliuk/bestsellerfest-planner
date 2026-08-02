import { useMemo, useState } from 'react';
import { isDisputed, passesThreshold, pendingCount, THRESHOLD_LABEL, wanters, type MemberPlan } from '../lib/group';
import { findOverlaps } from '../lib/schedule';
import { DAYS, RATABLE_EVENTS, STAGE_BY_ID, dayLabel } from '../program';
import { useStore } from '../store';
import type { Event, Threshold } from '../types';
import { RATING_WEIGHT } from '../types';
import { Badges, MemberChips } from './EventCard';
import { VisibilityPicker } from './VisibilityPicker';

type Tab = 'common' | 'disputed' | 'mine';

export function SummaryView({ onOpen }: { onOpen: (e: Event) => void }) {
  const { myPlan, members, memberPlans, activeGroup, threshold, setThreshold } = useStore();
  const [tab, setTab] = useState<Tab>('common');
  const [compare, setCompare] = useState<[Event, Event] | null>(null);

  const isGroup = !!activeGroup && members.length > 1;

  const allPlans: MemberPlan[] = useMemo(() => {
    const mine: MemberPlan = { id: 'me', plan: myPlan };
    if (!isGroup) return [mine];
    return [
      mine,
      ...members
        .filter((m) => !m.isMe)
        .map((m) => ({ id: m.id, plan: memberPlans[m.id] ?? { ratings: {}, notes: {} } })),
    ];
  }, [myPlan, members, memberPlans, isGroup]);

  const nameOf = (planId: string) =>
    planId === 'me' ? 'Я' : members.find((m) => m.id === planId)?.name ?? '?';

  const commonEvents = useMemo(
    () =>
      RATABLE_EVENTS.filter((e) =>
        passesThreshold(wanters(e.id, allPlans).length, allPlans.length, isGroup ? threshold : 'any'),
      ),
    [allPlans, threshold, isGroup],
  );

  const disputedEvents = useMemo(
    () => (isGroup ? RATABLE_EVENTS.filter((e) => isDisputed(e.id, allPlans)) : []),
    [allPlans, isGroup],
  );

  const myEvents = useMemo(
    () =>
      RATABLE_EVENTS.filter((e) => {
        const r = myPlan.ratings[e.id];
        return r && RATING_WEIGHT[r] >= 2;
      }),
    [myPlan],
  );

  const commonIds = useMemo(() => new Set(commonEvents.map((e) => e.id)), [commonEvents]);
  const overlaps = useMemo(() => findOverlaps(RATABLE_EVENTS, commonIds), [commonIds]);
  const overlapIds = useMemo(() => {
    const m = new Map<string, Event[]>();
    for (const { a, b } of overlaps) {
      m.set(a.id, [...(m.get(a.id) ?? []), b]);
      m.set(b.id, [...(m.get(b.id) ?? []), a]);
    }
    return m;
  }, [overlaps]);

  const list = tab === 'common' ? commonEvents : tab === 'disputed' ? disputedEvents : myEvents;

  return (
    <div className="summary">
      <div className="summary__stats">
        <span>
          {isGroup ? 'Спільних' : 'Обраних'}: <strong>{commonEvents.length}</strong>
        </span>
        <span className={overlaps.length ? 'stat--bad' : ''}>
          Накладки: <strong>{overlaps.length}</strong>
        </span>
        {isGroup && (
          <span className={disputedEvents.length ? 'stat--warn' : ''}>
            Спірні: <strong>{disputedEvents.length}</strong>
          </span>
        )}
        {isGroup && (
          <select value={threshold} onChange={(e) => setThreshold(e.target.value as Threshold)}>
            {(Object.keys(THRESHOLD_LABEL) as Threshold[]).map((t) => (
              <option key={t} value={t}>
                {THRESHOLD_LABEL[t]}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="summary__tabs">
        <button className={`day-tab ${tab === 'common' ? 'is-active' : ''}`} onClick={() => setTab('common')}>
          {isGroup ? 'Спільні події' : 'Мій вибір'}
        </button>
        {isGroup && (
          <button
            className={`day-tab ${tab === 'disputed' ? 'is-active' : ''}`}
            onClick={() => setTab('disputed')}
          >
            Спірні
          </button>
        )}
        {isGroup && (
          <button className={`day-tab ${tab === 'mine' ? 'is-active' : ''}`} onClick={() => setTab('mine')}>
            Тільки мої «Так+»
          </button>
        )}
        <VisibilityPicker />
      </div>

      {overlaps.length > 0 && tab === 'common' && (
        <div className="summary__overlaps">
          {overlaps.map(({ a, b }, i) => (
            <button key={i} className="overlap-line" onClick={() => setCompare([a, b])}>
              ⚠ {dayLabel(a.dayId)}, {a.start} — «{a.title}» перетинається з «{b.title}» ({b.start})
            </button>
          ))}
        </div>
      )}

      <div className="summary__days">
        {DAYS.map((d) => {
          const dayList = list
            .filter((e) => e.dayId === d.id)
            .sort((a, b) => a.startMin - b.startMin || a.stageId.localeCompare(b.stageId));
          return (
            <div key={d.id} className="summary__day">
              <h3>
                {d.label} <small>{d.weekday}</small>
              </h3>
              {dayList.length === 0 && <p className="summary__empty">Порожньо.</p>}
              {dayList.map((e) => {
                const want = wanters(e.id, allPlans);
                const pending = pendingCount(e.id, allPlans);
                const ov = overlapIds.get(e.id);
                const disputed = isDisputed(e.id, allPlans);
                return (
                  <div
                    key={e.id}
                    className={`summary-row ${disputed ? 'summary-row--conflict' : ''} ${
                      ov && tab === 'common' ? 'summary-row--overlap' : ''
                    }`}
                    onClick={() => onOpen(e)}
                  >
                    <span className="summary-row__time">{e.start}</span>
                    <span className="summary-row__body">
                      <span className="summary-row__title">
                        {e.title} <Badges e={e} />
                      </span>
                      <span className="summary-row__meta">
                        {STAGE_BY_ID.get(e.stageId)?.name}
                        {isGroup &&
                          ` · хочуть ${want.length} з ${allPlans.length}` +
                            (pending > 0 ? ` · без оцінки: ${pending}` : '')}
                        {disputed ? ' · спірна' : ''}
                      </span>
                    </span>
                    <MemberChips e={e} plans={memberPlans} />
                    {ov && tab === 'common' && (
                      <button
                        className="summary-row__ov"
                        title={`Накладка з: ${ov.map((x) => x.title).join('; ')}`}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setCompare([e, ov[0]]);
                        }}
                      >
                        ⚠
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {compare && (
        <div className="compare-backdrop" onClick={() => setCompare(null)}>
          <div className="compare" onClick={(e) => e.stopPropagation()}>
            <div className="compare__head">
              <h3>Накладка — вирішіть, куди йдете</h3>
              <button className="side-panel__close" onClick={() => setCompare(null)}>
                ✕
              </button>
            </div>
            <div className="compare__cols">
              {compare.map((e) => (
                <div key={e.id} className="compare__col" onClick={() => onOpen(e)}>
                  <div className="summary-row__time">
                    {e.start}–{e.end} · {STAGE_BY_ID.get(e.stageId)?.name}
                  </div>
                  <strong>{e.title}</strong> <Badges e={e} />
                  {e.description && <p>{e.description}</p>}
                  {e.speakers.length > 0 && <p>{e.speakers.join(', ')}</p>}
                  <div className="compare__ratings">
                    Хочуть: {wanters(e.id, allPlans).map(nameOf).join(', ') || 'ніхто'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
