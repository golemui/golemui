import {
  openAtTheEnd,
  sameInTheBrowser,
  serverStyle,
  type StyleValue,
} from '../support/style-values';

// The server spec checks that the server writes these texts. Only a browser shows how a browser
// reads them.
describe('the styles of a server render in the browser', () => {
  const readStyle = (write: (element: HTMLElement) => void) => {
    const element = document.createElement('div');
    write(element);
    return element.style;
  };
  const fromServer = (text: string) => readStyle((element) => element.setAttribute('style', text));
  const fromBrowser = ({ property, value }: StyleValue) =>
    readStyle(({ style }) => {
      style.setProperty(property, value);
      style.setProperty('--after', '1');
    });

  it('has the style that setProperty() gives for the same value', () => {
    for (const entry of sameInTheBrowser) {
      expect(fromServer(serverStyle(entry)).cssText, `${entry.property}: ${entry.value}`).to.equal(
        fromBrowser(entry).cssText,
      );
    }
  });

  it('loses no declaration after a value that stays open', () => {
    for (const entry of openAtTheEnd) {
      const text = `${entry.property}: ${entry.value}`;
      expect(fromBrowser(entry).getPropertyValue(entry.property), text).to.not.equal('');
      expect(
        fromServer(serverStyle({ ...entry, written: true })).getPropertyValue('--after'),
        text,
      ).to.equal('');
      expect(fromServer(serverStyle(entry)).getPropertyValue('--after'), text).to.equal('1');
    }
  });
});
