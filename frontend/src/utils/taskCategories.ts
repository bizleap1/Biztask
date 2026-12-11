export const DEV_CATEGORIES = [
  'Website Development', 'Frontend Change', 'Backend API', 'Bug Fix',
  'UI/UX Update', 'Deployment', 'Database Work', 'Client Website Update',
  'Performance Optimization', 'Technical SEO Fix', 'GitHub/Code Review', 'Other',
];

export const MEDIA_CATEGORIES = [
  'Instagram Post', 'Instagram Reel', 'LinkedIn Post', 'Video Editing',
  'Content Calendar', 'Caption Writing', 'SEO On-page', 'SEO Off-page',
  'Keyword Research', 'Meta Ads Campaign', 'Campaign Report', 'Creative Design',
  'Client Social Media Report', 'Other',
];

export const getCategoriesForDept = (deptName?: string) => {
  const lower = (deptName || '').toLowerCase();
  if (lower.includes('dev') || lower.includes('tech') || lower.includes('eng')) return DEV_CATEGORIES;
  if (lower.includes('media') || lower.includes('social') || lower.includes('content')) return MEDIA_CATEGORIES;
  return [...DEV_CATEGORIES, ...MEDIA_CATEGORIES.filter((c) => c !== 'Other')];
};
