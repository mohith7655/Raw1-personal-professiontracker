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
});
