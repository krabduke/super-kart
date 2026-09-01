export type KartSpec = {
  id: string
  name: string
  weight: 'light' | 'medium' | 'heavy'
  /** kart shell and helmet */
  body: number
  /** darker accent: skirt, seat, engine */
  trim: number
  /** skin */
  driver: number
  /** the driver's shirt, so the character reads separately from the kart */
  shirt: number
}

/** Spec section 11.4. Body colour is what tells them apart at 32px, so it leads. */
export const CHARACTERS: KartSpec[] = [
  { id: 'zip',      name: 'Zip',      weight: 'light',  body: 0x38c018, trim: 0x186810, driver: 0xf8d8a8 , shirt: 0xf8f8f8 },
  { id: 'blip',     name: 'Blip',     weight: 'light',  body: 0x2058f8, trim: 0x102888, driver: 0xf8d8a8 , shirt: 0xffd23d },
  { id: 'sprocket', name: 'Sprocket', weight: 'light',  body: 0xf8d800, trim: 0x986800, driver: 0xc89060 , shirt: 0x2e4a8f },
  { id: 'wisp',     name: 'Wisp',     weight: 'medium', body: 0xd038c8, trim: 0x781868, driver: 0xf8d8a8 , shirt: 0x2ee6c8 },
  { id: 'nova',     name: 'Nova',     weight: 'medium', body: 0x18c8c8, trim: 0x086868, driver: 0x906040 , shirt: 0xf85a8f },
  { id: 'cinder',   name: 'Cinder',   weight: 'medium', body: 0xf87800, trim: 0x983800, driver: 0xc89060 , shirt: 0x2a2a3a },
  { id: 'torque',   name: 'Torque',   weight: 'heavy',  body: 0x6820c8, trim: 0x381068, driver: 0xf8d8a8 , shirt: 0x9de84a },
  { id: 'rhino',    name: 'Rhino',    weight: 'heavy',  body: 0xf83820, trim: 0x981010, driver: 0x906040 , shirt: 0xf8f0d0 },
]
