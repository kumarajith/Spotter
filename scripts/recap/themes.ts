export interface Theme {
  name: string;
  bg: string;
  surface: string;
  text: string;
  muted: string;
  workout: string;
  rest: string;
  empty: string;
  bar: string;
  /** Month bars other than the busiest month. */
  barDim: string;
  barTrack: string;
  /** Font of the big numbers and headings. */
  display: string;
  displayWeight: 500 | 700;
  /** Font and style of the one-liner. */
  quoteFont: string;
  quoteStyle: 'normal' | 'italic';
  quoteWeight: 400 | 500 | 700;
  /** Tiles get their own colours in some themes. */
  tileBg: string[];
  tileText: string[];
}

export const THEMES: Record<string, Theme> = {
  midnight: {
    name: 'midnight',
    bg: '#0B0F14',
    surface: '#151B23',
    text: '#F2F5F7',
    muted: '#8B97A3',
    workout: '#3DDC84',
    rest: '#4C8DFF',
    empty: '#1C232C',
    bar: '#3DDC84',
    barDim: '#26894F',
    barTrack: '#1C232C',
    display: 'Space Grotesk',
    displayWeight: 700,
    quoteFont: 'Space Grotesk',
    quoteStyle: 'normal',
    quoteWeight: 500,
    tileBg: ['#151B23', '#151B23', '#151B23', '#151B23'],
    tileText: ['#F2F5F7', '#F2F5F7', '#F2F5F7', '#F2F5F7'],
  },
  paper: {
    name: 'paper',
    bg: '#F4EFE6',
    surface: '#EAE3D6',
    text: '#1F1C17',
    muted: '#6E665A',
    workout: '#2F7D4F',
    rest: '#7FA3C9',
    empty: '#E3DBCC',
    bar: '#2F7D4F',
    barDim: '#8DB59A',
    barTrack: '#E3DBCC',
    display: 'Fraunces',
    displayWeight: 700,
    quoteFont: 'Fraunces',
    quoteStyle: 'italic',
    quoteWeight: 400,
    tileBg: ['#EAE3D6', '#EAE3D6', '#EAE3D6', '#EAE3D6'],
    tileText: ['#1F1C17', '#1F1C17', '#1F1C17', '#1F1C17'],
  },
  electric: {
    name: 'electric',
    bg: '#4B23E8',
    surface: '#5B37F0',
    text: '#FFFFFF',
    muted: '#C9BEFF',
    workout: '#C6FF3D',
    rest: '#FF9BDD',
    empty: '#6446F2',
    bar: '#C6FF3D',
    barDim: '#9C86FF',
    barTrack: '#6446F2',
    display: 'Space Grotesk',
    displayWeight: 700,
    quoteFont: 'Space Grotesk',
    quoteStyle: 'normal',
    quoteWeight: 700,
    tileBg: ['#C6FF3D', '#FF9BDD', '#FFFFFF', '#FFD23F'],
    tileText: ['#1A1046', '#1A1046', '#1A1046', '#1A1046'],
  },
};
