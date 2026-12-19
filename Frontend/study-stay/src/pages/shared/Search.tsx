import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LayoutGrid, Map as MapIcon, Rows3, Search as SearchIcon, SlidersHorizontal, X } from 'lucide-react';
import { propertiesApi, type PropertyFilters } from '../../services/endpoints';
import type { Meta, Property } from '../../types';
import { PropertyCard, PropertyCardSkeleton } from '../../components/property/PropertyCard';
import { PropertiesMap } from '../../components/map/PropertiesMap';
import { Button, Chip, EmptyState, ErrorState, Field, Input, Modal, Pagination, Select } from '../../components/ui';
import { useUniversities } from '../../context/UniversitiesContext';
import { useDebounced } from '../../lib/useAsync';
import { errorMessage } from '../../lib/errors';
import { GENDER_POLICIES, MAX_DISTANCE_KM, RENTAL_TYPES } from '../../lib/constants';
import { num } from '../../lib/format';
import { cx } from '../../lib/cx';

const SORTS = [
  { value: '', label: 'الأحدث' },
  { value: 'distance', label: 'الأقرب للجامعة' },
  { value: 'price_asc', label: 'السعر: الأقل أولًا' },
  { value: 'price_desc', label: 'السعر: الأعلى أولًا' },
  { value: 'area_desc', label: 'المساحة: الأكبر' },
];
type View = 'list' | 'split' | 'map';

export default function Search() {
  const universities = useUniversities();
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<Property[]>([]);
  const [meta, setMeta] = useState<Meta | undefined>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [searchText, setSearchText] = useState(params.get('search') ?? '');
  const debouncedText = useDebounced(searchText, 450);

  const get = (key: string) => params.get(key) ?? '';
  const view = (get('view') as View) || 'split';
  const page = Number(get('page')) || 1;

  const update = useCallback((changes: Record<string, string | null>, keepPage = false) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      Object.entries(changes).forEach(([key, value]) => { if (value) next.set(key, value); else next.delete(key); });
      if (!keepPage) next.delete('page');
      return next;
    }, { replace: true });
  }, [setParams]);

  useEffect(() => { if (debouncedText !== get('search')) update({ search: debouncedText || null }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [debouncedText]);

  const filters: PropertyFilters = useMemo(() => ({
    search: get('search'), university_id: get('university_id'), max_distance_km: get('university_id') ? get('max_distance_km') : '',
    min_rent: get('min_rent'), max_rent: get('max_rent'), rooms: get('rooms'), rental_type: get('rental_type'), gender: get('gender'),
    verified_owner: get('verified_owner'), sort: get('sort') || (get('university_id') ? 'distance' : ''), page, limit: view === 'map' ? 50 : 12,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [params, page, view]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    propertiesApi.search(filters)
      .then((result) => { if (active) { setItems(result.items); setMeta(result.meta); } })
      .catch((err) => { if (active) setError(errorMessage(err, 'تعذر تحميل العقارات')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filters]);

  const university = universities.find((u) => String(u.id) === get('university_id')) ?? null;
  const activeCount = ['max_distance_km', 'min_rent', 'max_rent', 'rooms', 'rental_type', 'gender', 'verified_owner'].filter((key) => get(key)).length;
  const selectedProperty = items.find((item) => item.id === selected) ?? null;
  const mapItems = items.filter((item) => item.latitude !== null);
  const clearAll = () => { setSearchText(''); setParams(new URLSearchParams(get('university_id') ? { university_id: get('university_id') } : {}), { replace: true }); };

  const chips: Array<{ label: string; clear: () => void }> = [];
  if (get('max_distance_km')) chips.push({ label: `حتى ${num(get('max_distance_km'))} كم`, clear: () => update({ max_distance_km: null }) });
  if (get('min_rent') || get('max_rent')) chips.push({ label: `السعر ${get('min_rent') ? num(get('min_rent')) : '٠'} - ${get('max_rent') ? num(get('max_rent')) : '∞'}`, clear: () => update({ min_rent: null, max_rent: null }) });
  if (get('rooms')) chips.push({ label: `${num(get('rooms'))}+ غرف`, clear: () => update({ rooms: null }) });
  if (get('rental_type')) chips.push({ label: RENTAL_TYPES.find((t) => t.value === get('rental_type'))?.title ?? '', clear: () => update({ rental_type: null }) });
  if (get('gender')) chips.push({ label: GENDER_POLICIES.find((g) => g.value === get('gender'))?.label ?? '', clear: () => update({ gender: null }) });
  if (get('verified_owner')) chips.push({ label: 'مالك موثّق', clear: () => update({ verified_owner: null }) });

  const list = (
    <div>
      {loading ? (
        <div className={cx('grid gap-5', view === 'split' ? 'sm:grid-cols-2 2xl:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3')}>{Array.from({ length: 6 }).map((_, index) => <PropertyCardSkeleton key={index} />)}</div>
      ) : error ? <ErrorState message={error} onRetry={() => update({}, true)} />
        : items.length === 0 ? (
          <EmptyState icon={<SearchIcon size={30} />} title="لا توجد نتائج مطابقة" text={university ? `لا توجد عقارات متاحة قريبة من ${university.name} بهذه الشروط. جرّب توسيع نطاق المسافة أو إزالة بعض الفلاتر.` : 'جرّب تغيير الفلاتر أو توسيع البحث.'}
            action={<div className="flex flex-wrap justify-center gap-2.5">{activeCount > 0 && <Button variant="secondary" onClick={clearAll}>مسح الفلاتر</Button>}{university && !get('max_distance_km') ? null : <Button onClick={() => update({ max_distance_km: String(MAX_DISTANCE_KM) })}>وسّع نطاق المسافة</Button>}</div>} />
        ) : (
          <>
            <div className={cx('grid gap-5', view === 'split' ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3')}>
              {items.map((property) => <PropertyCard key={property.id} property={property} active={hover === property.id} onHover={setHover} />)}
            </div>
            <Pagination page={meta?.page ?? page} totalPages={meta?.totalPages ?? 1} onChange={(next) => { update({ page: String(next) }, true); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
          </>
        )}
    </div>
  );

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-6">
      <div className="mb-5">
        <h1 className="text-[30px] font-bold leading-tight text-ink-900">{university ? `سكن قريب من ${university.name}` : 'ابحث عن سكنك'}</h1>
        <p className="mt-1 text-[15px] text-ink-500">{loading ? 'جاري البحث…' : `${num(meta?.total ?? items.length)} ${(meta?.total ?? items.length) === 1 ? 'عقار متاح' : 'عقارًا متاحًا'}`}{university && ' · مرتبة حسب القرب من الجامعة'}</p>
      </div>

      <div className="sticky top-16 z-20 -mx-4 mb-6 border-y border-ink-200/70 bg-ink-50/90 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:top-16">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="min-w-[220px] flex-1 sm:max-w-sm"><Input aria-label="بحث" placeholder="ابحث بالحي أو العنوان…" startIcon={<SearchIcon size={18} />} value={searchText} onChange={(event) => setSearchText(event.target.value)} /></div>
          <div className="w-52"><Select aria-label="الجامعة" value={get('university_id')} onChange={(event) => update({ university_id: event.target.value || null, max_distance_km: null, sort: event.target.value ? 'distance' : null })}><option value="">كل الجامعات</option>{universities.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></div>
          <div className="hidden w-48 md:block"><Select aria-label="الترتيب" value={get('sort') || (get('university_id') ? 'distance' : '')} onChange={(event) => update({ sort: event.target.value || null })}>{SORTS.filter((s) => s.value !== 'distance' || get('university_id')).map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select></div>
          <Button variant="secondary" onClick={() => setFiltersOpen(true)}><SlidersHorizontal size={17} />تصفية{activeCount > 0 && <span className="rounded-full bg-sand-400 px-1.5 text-xs font-bold text-ink-950">{num(activeCount)}</span>}</Button>
          <div className="ms-auto hidden rounded-xl bg-ink-100 p-1 md:flex" role="tablist" aria-label="طريقة العرض">
            {([['list', LayoutGrid, 'قائمة'], ['split', Rows3, 'مقسّم'], ['map', MapIcon, 'خريطة']] as const).map(([value, Icon, label]) => (
              <button key={value} type="button" role="tab" aria-selected={view === value} onClick={() => update({ view: value === 'split' ? null : value }, true)} className={cx('flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold', view === value ? 'bg-white text-brand-800 shadow-sm' : 'text-ink-600')}><Icon size={16} />{label}</button>
            ))}
          </div>
          <button type="button" className="grid size-11 place-items-center rounded-xl bg-white text-ink-700 shadow-sm md:hidden" onClick={() => update({ view: view === 'map' ? 'list' : 'map' }, true)} aria-label="تبديل الخريطة">{view === 'map' ? <LayoutGrid size={19} /> : <MapIcon size={19} />}</button>
        </div>
        {chips.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {chips.map((chip) => (<button key={chip.label} type="button" onClick={chip.clear} className="inline-flex items-center gap-1.5 rounded-full bg-brand-100 px-3 py-1 text-sm font-semibold text-brand-800 hover:bg-brand-200">{chip.label}<X size={13} /></button>))}
            <button type="button" onClick={clearAll} className="text-sm font-semibold text-ink-500 hover:text-ink-800">مسح الكل</button>
          </div>
        )}
      </div>

      {view === 'list' && list}
      {view === 'map' && (
        <div className="relative h-[calc(100vh-17rem)] min-h-[460px] overflow-hidden rounded-3xl border border-ink-200 shadow-card">
          <PropertiesMap properties={mapItems} universities={universities} activeId={selected} onSelect={setSelected} focusUniversity={university} />
          {selectedProperty && (<div className="absolute inset-x-3 bottom-3 z-[500] mx-auto max-w-md"><div className="relative"><button type="button" onClick={() => setSelected(null)} className="absolute end-2 top-2 z-10 grid size-8 place-items-center rounded-full bg-white shadow" aria-label="إغلاق"><X size={16} /></button><PropertyCard property={selectedProperty} layout="row" /></div></div>)}
          {!loading && mapItems.length === 0 && <div className="absolute inset-0 z-[400] grid place-items-center bg-white/70"><p className="rounded-xl bg-white px-4 py-2 font-semibold text-ink-700 shadow">لا توجد عقارات على الخريطة بهذه الشروط</p></div>}
        </div>
      )}
      {view === 'split' && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)]">
          <div>{list}</div>
          <div className="sticky top-40 hidden h-[calc(100vh-11rem)] overflow-hidden rounded-3xl border border-ink-200 shadow-card lg:block">
            <PropertiesMap properties={mapItems} universities={universities} activeId={hover ?? selected} onSelect={(id) => { setSelected(id); document.getElementById(`p-${id}`)?.scrollIntoView(); window.location.hash = ''; }} focusUniversity={university} />
          </div>
        </div>
      )}

      <FilterDrawer open={filtersOpen} onClose={() => setFiltersOpen(false)} values={{ max_distance_km: get('max_distance_km'), min_rent: get('min_rent'), max_rent: get('max_rent'), rooms: get('rooms'), rental_type: get('rental_type'), gender: get('gender'), verified_owner: get('verified_owner'), sort: get('sort') }}
        hasUniversity={Boolean(get('university_id'))} onApply={(values) => { update(values); setFiltersOpen(false); }} onReset={() => { update({ max_distance_km: null, min_rent: null, max_rent: null, rooms: null, rental_type: null, gender: null, verified_owner: null }); setFiltersOpen(false); }} />
    </div>
  );
}

interface DrawerProps { open: boolean; onClose: () => void; values: Record<string, string>; hasUniversity: boolean; onApply: (values: Record<string, string | null>) => void; onReset: () => void }
const FilterDrawer = ({ open, onClose, values, hasUniversity, onApply, onReset }: DrawerProps) => {
  const [draft, setDraft] = useState(values);
  useEffect(() => { if (open) setDraft(values); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [open]);
  const set = (key: string, value: string) => setDraft((current) => ({ ...current, [key]: current[key] === value && ['rental_type', 'gender', 'rooms'].includes(key) ? '' : value }));
  return (
    <Modal open={open} onClose={onClose} title="تصفية النتائج" size="md" footer={<><Button variant="ghost" onClick={onReset}>مسح الفلاتر</Button><Button onClick={() => onApply(Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, v || null])))}>عرض النتائج</Button></>}>
      <div className="space-y-6">
        {hasUniversity && (
          <Field label={`أقصى مسافة من الجامعة: ${draft.max_distance_km ? `${num(draft.max_distance_km)} كم` : 'بدون حد'}`}>
            <input type="range" min={1} max={MAX_DISTANCE_KM} step={0.5} value={draft.max_distance_km || MAX_DISTANCE_KM} onChange={(event) => set('max_distance_km', Number(event.target.value) >= MAX_DISTANCE_KM ? '' : event.target.value)} className="w-full accent-brand-700" />
            <div className="flex justify-between text-xs text-ink-400"><span>١ كم</span><span>{num(MAX_DISTANCE_KM)} كم</span></div>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-4">
          <Field label="أقل سعر (ج.م)"><Input type="number" inputMode="numeric" min={0} value={draft.min_rent} onChange={(event) => set('min_rent', event.target.value)} placeholder="٠" /></Field>
          <Field label="أعلى سعر (ج.م)"><Input type="number" inputMode="numeric" min={0} value={draft.max_rent} onChange={(event) => set('max_rent', event.target.value)} placeholder="بدون حد" /></Field>
        </div>
        <Field label="نظام التأجير"><div className="flex flex-wrap gap-2">{RENTAL_TYPES.map((type) => <Chip key={type.value} active={draft.rental_type === type.value} onClick={() => set('rental_type', type.value)}>{type.title}</Chip>)}</div></Field>
        <Field label="عدد الغرف (على الأقل)"><div className="flex gap-2">{['1', '2', '3', '4', '5'].map((n) => <Chip key={n} active={draft.rooms === n} onClick={() => set('rooms', n)}>{num(n)}+</Chip>)}</div></Field>
        <Field label="مخصص لـ"><div className="flex flex-wrap gap-2">{GENDER_POLICIES.filter((g) => g.value !== 'any').map((g) => <Chip key={g.value} active={draft.gender === g.value} onClick={() => set('gender', g.value)}>{g.label}</Chip>)}</div></Field>
        <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-ink-200 p-3.5"><input type="checkbox" className="size-5 accent-brand-700" checked={draft.verified_owner === '1'} onChange={(event) => set('verified_owner', event.target.checked ? '1' : '')} /><span className="text-sm font-semibold text-ink-800">ملاك موثّقون فقط</span></label>
      </div>
    </Modal>
  );
};
