// Only the entry point this page uses, as an app imports it.
import '@golemui/gui-components/table';
import type { GuiTable } from '@golemui/gui-components/table';
import '../shell';

const pickable = document.querySelector<GuiTable>('#pickable');
if (pickable) {
  pickable.rows = [
    { id: 'A-1042', customer: 'Ada Lovelace', total: 1280.5 },
    { id: 'A-1043', customer: 'Grace Hopper', total: 310 },
    { id: 'A-1044', customer: 'Alan Turing', total: 95.2 },
  ];
}
