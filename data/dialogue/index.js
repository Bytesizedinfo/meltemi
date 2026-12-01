// Every dialogue module by name, for the dialogue engine and tests_dialogue.js. One module per mission, plus the street
// chorus (ambient) and the phone threads (phone). State names: ./state.js. Format: docs/story-bible.md "Dialogue format".
import { SCENES as m01 } from './m01.js';
import { SCENES as m02 } from './m02.js';
import { SCENES as m03 } from './m03.js';
import { SCENES as m04 } from './m04.js';
import { SCENES as m05 } from './m05.js';
import { SCENES as m06 } from './m06.js';
import { SCENES as m07 } from './m07.js';
import { SCENES as m08 } from './m08.js';
import { SCENES as m09 } from './m09.js';
import { SCENES as m10 } from './m10.js';
import { SCENES as m11 } from './m11.js';
import { SCENES as m12 } from './m12.js';
import { SCENES as ambient } from './ambient.js';
import { SCENES as phone } from './phone.js';

export const MODULES = { m01, m02, m03, m04, m05, m06, m07, m08, m09, m10, m11, m12, ambient, phone };
// all scenes by id (ids are unique across modules and start with the module name)
export const SCENES = Object.assign({}, ...Object.values(MODULES));
