/**
 * Screen tests only (the `dom` project). `waitFor` and `findBy*` give up after 1 s by default, while a lazily loaded
 * view can take longer than that on a busy machine: such a test failed in the full run and passed alone. They wait 30 s
 * here, inside the 60 s a test has; a view that never comes still fails its test.
 */
import { configure } from '@testing-library/react';

configure({ asyncUtilTimeout: 30_000 });
