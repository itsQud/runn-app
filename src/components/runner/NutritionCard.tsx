// Nutrition on the Today screen: today's dish from the Runn trainer (photo, calories, protein, how well
// it suits today's training) and, on tap, the full recipe with the last 10 dishes to browse.
import { useState } from 'react';
import type { Recipe } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { t } from '../../i18n/i18n';
import { formatDate } from '../../lib/format';
import { Card, CardTitle, Icon, Modal } from '../ui';

const MEAL: Record<Recipe['meal'], () => string> = {
  breakfast: () => t('Breakfast'),
  lunch: () => t('Lunch'),
  dinner: () => t('Dinner'),
  snack: () => t('Snack'),
};

const photoUrl = (r: Recipe) => (r.image ? `/api/nutrition/images/${r.image}` : null);

function Photo({ recipe, className }: { recipe: Recipe; className: string }) {
  const url = photoUrl(recipe);
  return url ? (
    <img src={url} alt={recipe.title} loading="lazy" className={`object-cover bg-surface-container-high ${className}`} />
  ) : (
    <span aria-hidden className={`flex items-center justify-center bg-surface-container-high text-on-surface-variant ${className}`}>
      <Icon name="restaurant" className="!text-[28px]" />
    </span>
  );
}

/** "640 kcal · 38 g protein · 8/10 for today" */
function Facts({ r }: { r: Recipe }) {
  return (
    <p className="text-[11px] md:text-xs font-label text-on-surface-variant tabular-nums">
      {[`${Math.round(r.nutrition.kcal)} kcal`, t('{g} g protein', { g: Math.round(r.nutrition.proteinG) }), t('fits today {n}/10', { n: Math.round(r.fitScore) })].join(' · ')}
    </p>
  );
}

function RecipeView({ r }: { r: Recipe }) {
  const n = r.nutrition;
  return (
    <div className="space-y-5 text-sm font-body text-on-surface">
      <Photo recipe={r} className="w-full aspect-[4/3] rounded-2xl" />
      <p className="text-on-surface-variant leading-relaxed">{r.why}</p>
      <p className="leading-relaxed">{r.description}</p>

      <div className="grid grid-cols-5 gap-1.5 text-center">
        {[
          [`${Math.round(n.kcal)}`, 'kcal'],
          [`${Math.round(n.proteinG)} g`, t('protein')],
          [`${Math.round(n.carbsG)} g`, t('carbs')],
          [`${Math.round(n.fatG)} g`, t('fat')],
          [`${Math.round(n.fiberG)} g`, t('fibre')],
        ].map(([v, l]) => (
          <div key={l} className="rounded-xl bg-surface-container-low px-1 py-2">
            <p className="font-headline text-sm md:text-base tabular-nums">{v}</p>
            <p className="text-[10px] font-label text-on-surface-variant">{l}</p>
          </div>
        ))}
      </div>
      <p className="text-[11px] font-label text-on-surface-variant">{t('Per serving · {n} servings · {min} min', { n: r.servings, min: r.prepMinutes })}</p>

      <div className="grid sm:grid-cols-2 gap-2">
        <div className="rounded-xl bg-surface-container-low p-3">
          <p className="font-label font-semibold">{t('Nutritional value {n}/10', { n: Math.round(r.nutritionScore) })}</p>
          <p className="text-xs text-on-surface-variant mt-0.5">{r.nutritionNote}</p>
        </div>
        <div className="rounded-xl bg-surface-container-low p-3">
          <p className="font-label font-semibold">{t('Fits your running {n}/10', { n: Math.round(r.fitScore) })}</p>
          <p className="text-xs text-on-surface-variant mt-0.5">{r.fitNote}</p>
        </div>
      </div>

      <section>
        <h3 className="font-headline text-base mb-2">{t('Ingredients')}</h3>
        <ul className="space-y-1">
          {r.ingredients.map((i) => (
            <li key={`${i.item}${i.amount}`} className="flex justify-between gap-3 border-b border-outline-variant/20 pb-1">
              <span>{i.item}</span>
              <span className="text-on-surface-variant tabular-nums text-right">{i.amount}</span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="font-headline text-base mb-2">{t('How to make it')}</h3>
        <ol className="space-y-2 list-decimal pl-5 marker:text-on-surface-variant">
          {r.steps.map((s) => (
            <li key={s} className="leading-relaxed">
              {s}
            </li>
          ))}
        </ol>
      </section>

      {r.vitamins.length > 0 && (
        <section className="rounded-xl bg-surface-container-low p-3">
          <h3 className="font-label font-semibold mb-1.5 flex items-center gap-1.5">
            <Icon name="medication" className="!text-[18px] text-on-surface-variant" /> {t('Worth adding after a heavier week')}
          </h3>
          <ul className="space-y-1 text-xs">
            {r.vitamins.map((v) => (
              <li key={v.name}>
                <span className="font-semibold">{v.name}</span> – <span className="text-on-surface-variant">{v.why}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function RecipesModal({ recipes, first, onClose }: { recipes: Recipe[]; first: Recipe; onClose: () => void }) {
  const [open, setOpen] = useState(first);
  return (
    <Modal size="lg" title={open.title} subtitle={`${MEAL[open.meal]()} · ${formatDate(open.date, { weekday: 'long', month: 'long', day: 'numeric' })}`} onClose={onClose}>
      <RecipeView r={open} />
      {recipes.length > 1 && (
        <section className="mt-6">
          <h3 className="font-headline text-base mb-2">{t('Recent dishes')}</h3>
          <ul className="space-y-1.5">
            {recipes.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => setOpen(r)}
                  aria-current={r.id === open.id}
                  className={`w-full flex items-center gap-3 rounded-xl p-2 text-left ${r.id === open.id ? 'bg-surface-container' : 'hover:bg-surface-container-low'}`}
                >
                  <Photo recipe={r} className="w-12 h-12 rounded-lg shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm font-label font-semibold text-on-surface truncate">{r.title}</span>
                    <span className="block text-[11px] font-label text-on-surface-variant">{formatDate(r.date, { month: 'short', day: 'numeric' })} · {Math.round(r.nutrition.kcal)} kcal</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Modal>
  );
}

export function NutritionCard({ runnerId }: { runnerId: string }) {
  const { data } = useApi<{ active: boolean; today: Recipe | null; recipes: Recipe[] }>(`/api/runners/${runnerId}/nutrition`);
  const [open, setOpen] = useState<Recipe | null>(null);
  if (!data?.active) return null;
  const r = data.today;
  return (
    <Card className="p-4 md:p-6">
      <CardTitle
        action={
          data.recipes.length > 0 && (
            <button type="button" className="text-xs md:text-sm font-label text-on-surface-variant hover:text-on-surface" onClick={() => setOpen(r ?? data.recipes[0])}>
              {t('All dishes')}
            </button>
          )
        }
      >
        {t('Nutrition')}
      </CardTitle>
      {r ? (
        <button type="button" className="w-full flex items-start gap-3 md:gap-4 text-left" onClick={() => setOpen(r)}>
          <Photo recipe={r} className="w-20 h-20 md:w-28 md:h-28 rounded-xl shrink-0" />
          <span className="min-w-0 space-y-1">
            <span className="block text-[11px] font-label uppercase tracking-wide text-on-surface-variant">{MEAL[r.meal]()}</span>
            <span className="block font-headline text-base md:text-lg leading-snug text-on-surface">{r.title}</span>
            <Facts r={r} />
            <span className="text-xs md:text-sm font-body text-on-surface-variant line-clamp-2">{r.dayTip}</span>
          </span>
        </button>
      ) : (
        <p className="text-xs md:text-sm font-body text-on-surface-variant">{t('Today’s dish comes about 10 minutes after your morning data arrives.')}</p>
      )}
      {open && <RecipesModal recipes={data.recipes} first={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}
