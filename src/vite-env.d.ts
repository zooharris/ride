
declare const __BUILD__: string;
/** Set only by the journeys' own build of the site (playwright.config.ts): where their map stand-in answers. Never set
 *  in a build for riders; see src/map/look.ts. */
interface ImportMetaEnv { readonly VITE_MAP_ORIGIN?: string }
