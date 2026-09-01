export type KartSpec = {
  id: string
  name: string
  weight: 'light' | 'medium' | 'heavy'
  body: number
  trim: number
  driver: number
}

/** Spec section 11.4. Body colour is what tells them apart at 32px, so it leads. */
export const CHARACTERS: KartSpec[] = [
  { id: 'zip',      name: 'Zip',      weight: 'light',  body: 0x38c018, trim: 0x186810, driver: 0xf8d8a8 },
  { id: 'blip',     name: 'Blip',     weight: 'light',  body: 0x2058f8, trim: 0x102888, driver: 0xf8d8a8 },
  { id: 'sprocket', name: 'Sprocket', weight: 'light',  body: 0xf8d800, trim: 0x986800, driver: 0xc89060 },
  { id: 'wisp',     name: 'Wisp',     weight: 'medium', body: 0xd038c8, trim: 0x781868, driver: 0xf8d8a8 },
  { id: 'nova',     name: 'Nova',     weight: 'medium', body: 0x18c8c8, trim: 0x086868, driver: 0x906040 },
  { id: 'cinder',   name: 'Cinder',   weight: 'medium', body: 0xf87800, trim: 0x983800, driver: 0xc89060 },
  { id: 'torque',   name: 'Torque',   weight: 'heavy',  body: 0x6820c8, trim: 0x381068, driver: 0xf8d8a8 },
  { id: 'rhino',    name: 'Rhino',    weight: 'heavy',  body: 0xf83820, trim: 0x981010, driver: 0x906040 },
]
