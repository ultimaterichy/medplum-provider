// SPDX-FileCopyrightText: Copyright Orangebot, Inc. and Medplum contributors
// SPDX-License-Identifier: Apache-2.0

/**
 * Nigeria States and Local Government Areas (LGAs)
 *
 * This file contains a subset of major Nigerian states with their LGAs.
 * TODO: Add remaining states as needed.
 */

export interface StateLGA {
  readonly state: string;
  readonly lgas: readonly string[];
}

/**
 * Nigerian states and their Local Government Areas.
 * Currently includes 6 major states. Add more as needed.
 */
export const NIGERIA_STATES_LGAS: readonly StateLGA[] = [
  {
    state: 'FCT',
    lgas: ['Abaji', 'Bwari', 'Gwagwalada', 'Kuje', 'Kwali', 'Municipal Area Council'],
  },
  {
    state: 'Kaduna',
    lgas: [
      'Birnin Gwari',
      'Chikun',
      'Giwa',
      'Igabi',
      'Ikara',
      'Jaba',
      "Jema'a",
      'Kachia',
      'Kaduna North',
      'Kaduna South',
      'Kagarko',
      'Kajuru',
      'Kaura',
      'Kauru',
      'Kubau',
      'Kudan',
      'Lere',
      'Makarfi',
      'Sabon Gari',
      'Sanga',
      'Soba',
      'Zangon Kataf',
      'Zaria',
    ],
  },
  {
    state: 'Kano',
    lgas: [
      'Ajingi',
      'Albasu',
      'Bagwai',
      'Bebeji',
      'Bichi',
      'Bunkure',
      'Dala',
      'Dambatta',
      'Dawakin Kudu',
      'Dawakin Tofa',
      'Doguwa',
      'Fagge',
      'Gabasawa',
      'Garko',
      'Garun Mallam',
      'Gaya',
      'Gezawa',
      'Gwale',
      'Gwarzo',
      'Kabo',
      'Kano Municipal',
      'Karaye',
      'Kibiya',
      'Kiru',
      'Kumbotso',
      'Kunchi',
      'Kura',
      'Madobi',
      'Makoda',
      'Minjibir',
      'Nasarawa',
      'Rano',
      'Rimin Gado',
      'Rogo',
      'Shanono',
      'Sumaila',
      'Takai',
      'Tarauni',
      'Tofa',
      'Tsanyawa',
      'Tudun Wada',
      'Ungogo',
      'Warawa',
      'Wudil',
    ],
  },
  {
    state: 'Lagos',
    lgas: [
      'Agege',
      'Ajeromi-Ifelodun',
      'Alimosho',
      'Amuwo-Odofin',
      'Apapa',
      'Badagry',
      'Epe',
      'Eti-Osa',
      'Ibeju-Lekki',
      'Ifako-Ijaiye',
      'Ikeja',
      'Ikorodu',
      'Kosofe',
      'Lagos Island',
      'Lagos Mainland',
      'Mushin',
      'Ojo',
      'Oshodi-Isolo',
      'Shomolu',
      'Surulere',
    ],
  },
  {
    state: 'Oyo',
    lgas: [
      'Afijio',
      'Akinyele',
      'Atiba',
      'Atisbo',
      'Egbeda',
      'Ibadan North',
      'Ibadan North-East',
      'Ibadan North-West',
      'Ibadan South-East',
      'Ibadan South-West',
      'Ibarapa Central',
      'Ibarapa East',
      'Ibarapa North',
      'Ido',
      'Irepo',
      'Iseyin',
      'Itesiwaju',
      'Iwajowa',
      'Kajola',
      'Lagelu',
      'Ogbomosho North',
      'Ogbomosho South',
      'Ogo Oluwa',
      'Olorunsogo',
      'Oluyole',
      'Ona Ara',
      'Orelope',
      'Ori Ire',
      'Oyo East',
      'Oyo West',
      'Saki East',
      'Saki West',
      'Surulere',
    ],
  },
  {
    state: 'Rivers',
    lgas: [
      'Abua/Odual',
      'Ahoada East',
      'Ahoada West',
      'Akuku-Toru',
      'Andoni',
      'Asari-Toru',
      'Bonny',
      'Degema',
      'Eleme',
      'Emohua',
      'Etche',
      'Gokana',
      'Ikwerre',
      'Khana',
      'Obio/Akpor',
      'Ogba/Egbema/Ndoni',
      'Ogu/Bolo',
      'Okrika',
      'Omuma',
      'Opobo/Nkoro',
      'Oyigbo',
      'Port Harcourt',
      'Tai',
    ],
  },
  // TODO: Add remaining states
  // - Abia
  // - Adamawa
  // - Akwa Ibom
  // - Anambra
  // - Bauchi
  // - Bayelsa
  // - Benue
  // - Borno
  // - Cross River
  // - Delta
  // - Ebonyi
  // - Edo
  // - Ekiti
  // - Enugu
  // - Gombe
  // - Imo
  // - Jigawa
  // - Katsina
  // - Kebbi
  // - Kogi
  // - Kwara
  // - Nasarawa
  // - Niger
  // - Ogun
  // - Ondo
  // - Osun
  // - Plateau
  // - Sokoto
  // - Taraba
  // - Yobe
  // - Zamfara
];

/**
 * Get list of all state names
 */
export function getStateNames(): string[] {
  return NIGERIA_STATES_LGAS.map((s) => s.state);
}

/**
 * Get LGAs for a specific state
 * @param state - The state name
 * @returns Array of LGA names, or empty array if state not found
 */
export function getLGAsForState(state: string): string[] {
  const found = NIGERIA_STATES_LGAS.find((s) => s.state.toLowerCase() === state.toLowerCase());
  return found ? [...found.lgas] : [];
}

/**
 * Check if a state exists in the data
 * @param state - The state name to check
 */
export function isValidState(state: string): boolean {
  return NIGERIA_STATES_LGAS.some((s) => s.state.toLowerCase() === state.toLowerCase());
}

/**
 * Check if an LGA exists within a state
 * @param state - The state name
 * @param lga - The LGA name to check
 */
export function isValidLGA(state: string, lga: string): boolean {
  const lgas = getLGAsForState(state);
  return lgas.some((l) => l.toLowerCase() === lga.toLowerCase());
}
