import type { Color } from './draw';

/** The figure's colors, matched to the exercise pictures already in the app: a blue top, black shorts or leggings, white shoes. */
export const LIGHT: Record<Exclude<Color, 'none'>, string> = {
  ink: '#20242D', skin: '#F4BE98', skinFar: '#DBA27C', top: '#3F7FC6', topFar: '#336BAA', shorts: '#3A4050', shortsFar: '#2C313E', hair: '#4B3028', shoe: '#F7F9FB', shoeFar: '#DADFE7', sole: '#9AA4B4', shadow: '#20242D', mark: '#D0427A',
  pad1: '#596072', pad2: '#434A5A', pad3: '#343A48', steel1: '#C3CAD6', steel2: '#A3ACBB', steel3: '#828C9D', iron1: '#6A7284', iron2: '#474D5C', iron3: '#353A47', mat1: '#8FB4E0', mat2: '#7199CB', mat3: '#5F86B8', wall1: '#C9D1DC', wall2: '#B4BECC', wall3: '#A3AEBE',
  band: '#2F9E62', cable: '#4A5262', ball: '#A9B6C8', ballLine: '#8E9CB1', ballLight: '#C2CCDA',
};
