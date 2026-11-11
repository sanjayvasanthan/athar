/** The 114 sūrahs, in muṣḥaf order, with a consistent academic transliteration. */
export const SURAHS: string[] = [
  'al-Fātiḥah', 'al-Baqarah', 'Āl ʿImrān', 'an-Nisāʾ', 'al-Māʾidah', 'al-Anʿām', 'al-Aʿrāf', 'al-Anfāl', 'at-Tawbah', 'Yūnus',
  'Hūd', 'Yūsuf', 'ar-Raʿd', 'Ibrāhīm', 'al-Ḥijr', 'an-Naḥl', 'al-Isrāʾ', 'al-Kahf', 'Maryam', 'Ṭā Hā',
  'al-Anbiyāʾ', 'al-Ḥajj', 'al-Muʾminūn', 'an-Nūr', 'al-Furqān', 'ash-Shuʿarāʾ', 'an-Naml', 'al-Qaṣaṣ', 'al-ʿAnkabūt', 'ar-Rūm',
  'Luqmān', 'as-Sajdah', 'al-Aḥzāb', 'Sabaʾ', 'Fāṭir', 'Yā Sīn', 'aṣ-Ṣāffāt', 'Ṣād', 'az-Zumar', 'Ghāfir',
  'Fuṣṣilat', 'ash-Shūrā', 'az-Zukhruf', 'ad-Dukhān', 'al-Jāthiyah', 'al-Aḥqāf', 'Muḥammad', 'al-Fatḥ', 'al-Ḥujurāt', 'Qāf',
  'adh-Dhāriyāt', 'aṭ-Ṭūr', 'an-Najm', 'al-Qamar', 'ar-Raḥmān', 'al-Wāqiʿah', 'al-Ḥadīd', 'al-Mujādilah', 'al-Ḥashr', 'al-Mumtaḥanah',
  'aṣ-Ṣaff', 'al-Jumuʿah', 'al-Munāfiqūn', 'at-Taghābun', 'aṭ-Ṭalāq', 'at-Taḥrīm', 'al-Mulk', 'al-Qalam', 'al-Ḥāqqah', 'al-Maʿārij',
  'Nūḥ', 'al-Jinn', 'al-Muzzammil', 'al-Muddaththir', 'al-Qiyāmah', 'al-Insān', 'al-Mursalāt', 'an-Nabaʾ', 'an-Nāziʿāt', 'ʿAbasa',
  'at-Takwīr', 'al-Infiṭār', 'al-Muṭaffifīn', 'al-Inshiqāq', 'al-Burūj', 'aṭ-Ṭāriq', 'al-Aʿlā', 'al-Ghāshiyah', 'al-Fajr', 'al-Balad',
  'ash-Shams', 'al-Layl', 'aḍ-Ḍuḥā', 'ash-Sharḥ', 'at-Tīn', 'al-ʿAlaq', 'al-Qadr', 'al-Bayyinah', 'az-Zalzalah', 'al-ʿĀdiyāt',
  'al-Qāriʿah', 'at-Takāthur', 'al-ʿAṣr', 'al-Humazah', 'al-Fīl', 'Quraysh', 'al-Māʿūn', 'al-Kawthar', 'al-Kāfirūn', 'an-Naṣr',
  'al-Masad', 'al-Ikhlāṣ', 'al-Falaq', 'an-Nās'
]

export const HADITH_COLLECTIONS: string[] = [
  'Ṣaḥīḥ al-Bukhārī',
  'Ṣaḥīḥ Muslim',
  'Ṣaḥīḥ al-Bukhārī and Ṣaḥīḥ Muslim',
  'Sunan Abī Dāwūd',
  'Jāmiʿ at-Tirmidhī',
  'Sunan an-Nasāʾī',
  'Sunan Ibn Mājah',
  'Muwaṭṭaʾ Mālik',
  'Musnad Aḥmad',
  'Sunan ad-Dārimī',
  'al-Adab al-Mufrad',
  'Riyāḍ aṣ-Ṣāliḥīn',
  'al-Arbaʿūn an-Nawawiyyah',
  'Bulūgh al-Marām',
  'Mishkāt al-Maṣābīḥ'
]

export const HADITH_GRADES: string[] = ['Ṣaḥīḥ', 'Ḥasan', 'Ḥasan ṣaḥīḥ', 'Ḍaʿīf', 'Mawḍūʿ']

export type QuranRefStyle = 'numeric' | 'named' | 'bracket'

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'
export const toArabicDigits = (value: number | string): string => String(value).replace(/\d/g, (digit) => ARABIC_DIGITS[Number(digit)])

export interface QuranMeta {
  surah: number
  ayahFrom: number
  ayahTo?: number
  translator?: string
  refStyle: QuranRefStyle
}

export function quranReference(meta: QuranMeta): string {
  const name = SURAHS[meta.surah - 1] ?? ''
  const ayat = meta.ayahTo && meta.ayahTo > meta.ayahFrom ? `${meta.ayahFrom}–${meta.ayahTo}` : String(meta.ayahFrom)
  const translator = meta.translator?.trim() ? `; T: ${meta.translator.trim()}` : ''
  switch (meta.refStyle) {
    case 'named':
      return `(Sūrah ${name} ${meta.surah}:${ayat}${translator})`
    case 'bracket':
      return `[${name}: ${ayat}]${translator ? ` (${translator.slice(2)})` : ''}`
    default:
      return `(${meta.surah}:${ayat}${translator})`
  }
}

export interface HadithMeta {
  collection: string
  number?: string
  grade?: string
  narrator?: string
}

export function hadithReference(meta: HadithMeta): string {
  const parts = [meta.collection.trim() + (meta.number?.trim() ? ` ${meta.number.trim()}` : '')]
  if (meta.grade?.trim()) parts.push(meta.grade.trim())
  return `(${parts.filter(Boolean).join('; ')})`
}

export interface ScholarMeta {
  scholar: string
  honorific?: string
  source?: string
}

/** Attribution line for a scholar quotation, as ProseMirror inline JSON so the honorific keeps its mark. */
export function scholarReference(meta: ScholarMeta): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [{ type: 'text', text: `— ${meta.scholar.trim()}` }]
  if (meta.honorific) {
    out.push({ type: 'text', text: ' ' })
    out.push({ type: 'text', text: meta.honorific, marks: [{ type: 'honorific' }] })
  }
  if (meta.source?.trim()) out.push({ type: 'text', text: `, ${meta.source.trim()}` })
  return out
}
