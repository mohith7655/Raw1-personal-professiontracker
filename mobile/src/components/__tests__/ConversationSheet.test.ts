import { conversationSheetHeight } from '../ConversationSheet';

describe('conversationSheetHeight', () => {
  it('opens at half the available height', () => {
    expect(conversationSheetHeight(1000, 0)).toBe(500);
  });

  it('adds space for each exchange, then caps before full screen', () => {
    expect(conversationSheetHeight(1000, 2)).toBe(660);
    expect(conversationSheetHeight(1000, 6)).toBe(920);
    expect(conversationSheetHeight(1000, 20)).toBe(920);
  });

  it('lets a compact editor start shorter without changing its growth step', () => {
    expect(conversationSheetHeight(1000, 0, 0.42)).toBe(420);
    expect(conversationSheetHeight(1000, 1, 0.42)).toBe(500);
  });
});
