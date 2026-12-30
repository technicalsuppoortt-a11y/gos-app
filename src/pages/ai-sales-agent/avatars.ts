/**
 * The free 3D people an account can choose from for its AI assistant. They come from Microsoft Rocketbox (MIT licence, in
 * src/assets/sales-avatars/LICENSE.txt), cut down to head and shoulders. Every file has the same mouth shapes, so one
 * piece of code moves them all. Each stands in its own file, and a visitor only loads the one that was chosen.
 */
export type AvatarGroup = 'office' | 'everyday' | 'doctor';
export type Avatar = { id: string; name: string; arabic: string; woman: boolean; group: AvatarGroup };
const people = (rows: string, woman: boolean, group: AvatarGroup): Avatar[] => rows.split(', ').map(row => { const [id, name, arabic] = row.split(':'); return { id, name, arabic, woman, group }; });
export const AVATARS: Avatar[] = [
  ...people('noor:Noor:نور, layla:Layla:ليلى, maya:Maya:مايا, sofia:Sofia:صوفيا, dina:Dina:دينا, clara:Clara:كلارا', true, 'office'),
  ...people('adam:Adam:آدم, karim:Karim:كريم, tarek:Tarek:طارق, lucas:Lucas:لوكاس, kenji:Kenji:كينجي, victor:Victor:فيكتور, rami:Rami:رامي, henry:Henry:هنري', false, 'office'),
  ...people('amina:Amina:أمينة, emma:Emma:إيما, julia:Julia:جوليا, eva:Eva:إيفا, zara:Zara:زارا, mila:Mila:ميلا', true, 'everyday'),
  ...people('marco:Marco:ماركو, daniel:Daniel:دانيال, tom:Tom:توم, malik:Malik:مالك, hassan:Hassan:حسن, leo:Leo:ليو, jun:Jun:جون, felix:Felix:فيليكس, samuel:Samuel:صموئيل', false, 'everyday'),
  ...people('salma:Dr. Salma:د. سلمى', true, 'doctor'), ...people('omar:Dr. Omar:د. عمر', false, 'doctor'),
];
const files = import.meta.glob<string>('../../assets/sales-avatars/*.glb', { query: '?url', import: 'default' });
const pictures = import.meta.glob<string>('../../assets/sales-avatars/*.webp', { query: '?url', import: 'default', eager: true });
const at = (id: string, kind: string) => `../../assets/sales-avatars/${id}.${kind}`;
/** Its picture, for the list and for the moment before the 3D person is there. */
export const avatarPicture = (id: string): string | undefined => pictures[at(id, 'webp')];
export const avatarFile = (id: string): Promise<string> => files[at(id, 'glb')]?.() ?? Promise.reject(new Error('No such avatar'));
