import React from 'react';
import { Brief } from '../types';

interface BriefContentRequirementsProps {
  brief: Pick<Brief, 'content_requirements'>;
}

const BriefContentRequirements: React.FC<BriefContentRequirementsProps> = ({ brief }) => {
  const requirements = brief.content_requirements;
  if (!requirements || !Object.values(requirements).some(Boolean)) return null;

  const formatLabel = requirements.format === 'image'
    ? 'Image'
    : requirements.format === 'video'
      ? 'Vidéo'
      : requirements.format === 'either'
        ? 'Image ou vidéo'
        : null;

  const rows = [
    ['Format', formatLabel],
    ['Durée', requirements.duration],
    ['Ton', requirements.tone],
    ['À montrer', requirements.must_show],
    ['À éviter', requirements.prohibited],
  ].filter((row): row is [string, string] => Boolean(row[1]));

  if (rows.length === 0) return null;

  return (
    <section className="mt-4 rounded-2xl border border-[#128686]/10 bg-[#E7F4F4]/50 p-4">
      <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#0E6B6B]">Contenu attendu</h3>
      <dl className="space-y-2">
        {rows.map(([label, value]) => (
          <div key={label} className="grid gap-1 text-xs sm:grid-cols-[110px_1fr]">
            <dt className="font-bold text-gray-500">{label}</dt>
            <dd className="whitespace-pre-line text-gray-800">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
};

export default BriefContentRequirements;
