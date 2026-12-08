import { renderHook, act } from '@testing-library/react-native';
import { useConversationLoop, AUTO_CONTINUE_DELAY_MS } from '../src/hooks/useConversationLoop';

function setup(overrides = {}) {
  const ragIndexRef = { current: { totalChunks: 3 } };
  const props = {
    askTheRules: jest.fn(),
    stopAssistant: jest.fn(),
    isThinking: false,
    isListening: false,
    micPermissionStatus: 'granted',
    requestMicPermission: jest.fn(() => Promise.resolve('granted')),
    clearSpeechPermissionError: jest.fn(),
    ragIndexRef,
    ...overrides,
  };
  const hook = renderHook((p) => useConversationLoop(p), { initialProps: props });
  return { ...hook, props, ragIndexRef };
}

describe('useConversationLoop', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('starts closed with no dialog', () => {
    const { result } = setup();
    expect(result.current.isConvoOpen).toBe(false);
    expect(result.current.showMicDialog).toBe(false);
  });

  it('opens and asks immediately when mic permission is already granted', async () => {
    const { result, props, ragIndexRef } = setup();
    await act(() => result.current.startConversation());
    expect(props.requestMicPermission).not.toHaveBeenCalled();
    expect(result.current.isConvoOpen).toBe(true);
    expect(props.askTheRules).toHaveBeenCalledWith(ragIndexRef.current);
  });

  it('requests permission first, then asks when granted', async () => {
    const { result, props } = setup({ micPermissionStatus: 'undetermined' });
    await act(() => result.current.startConversation());
    expect(props.requestMicPermission).toHaveBeenCalledTimes(1);
    expect(result.current.isConvoOpen).toBe(true);
    expect(props.askTheRules).toHaveBeenCalledTimes(1);
  });

  it('shows the permission dialog and does not ask when permission is denied', async () => {
    const { result, props } = setup({
      micPermissionStatus: 'denied',
      requestMicPermission: jest.fn(() => Promise.resolve('denied')),
    });
    await act(() => result.current.startConversation());
    expect(result.current.showMicDialog).toBe(true);
    expect(result.current.isConvoOpen).toBe(false);
    expect(props.askTheRules).not.toHaveBeenCalled();
  });

  it('stopConversation closes the conversation and stops the assistant', async () => {
    const { result, props } = setup();
    await act(() => result.current.startConversation());
    act(() => result.current.stopConversation());
    expect(result.current.isConvoOpen).toBe(false);
    expect(props.stopAssistant).toHaveBeenCalledTimes(1);
  });

  it('dismissPermissionDialog hides the dialog, clears the speech error, and closes', async () => {
    const { result, props } = setup({
      micPermissionStatus: 'denied',
      requestMicPermission: jest.fn(() => Promise.resolve('denied')),
    });
    await act(() => result.current.startConversation());
    act(() => result.current.dismissPermissionDialog());
    expect(result.current.showMicDialog).toBe(false);
    expect(result.current.isConvoOpen).toBe(false);
    expect(props.clearSpeechPermissionError).toHaveBeenCalledTimes(1);
  });

  it('auto-starts the next turn after the assistant finishes answering', async () => {
    jest.useFakeTimers();
    const { result, rerender, props, ragIndexRef } = setup();
    await act(() => result.current.startConversation());
    props.askTheRules.mockClear();

    rerender({ ...props, isThinking: true });
    rerender({ ...props, isThinking: false });
    expect(props.askTheRules).not.toHaveBeenCalled();

    act(() => jest.advanceTimersByTime(AUTO_CONTINUE_DELAY_MS));
    expect(props.askTheRules).toHaveBeenCalledWith(ragIndexRef.current);
  });

  it('uses the latest askTheRules when the auto-continue timer fires', async () => {
    jest.useFakeTimers();
    const { result, rerender, props } = setup();
    await act(() => result.current.startConversation());

    const newerAsk = jest.fn();
    rerender({ ...props, isThinking: true });
    rerender({ ...props, isThinking: false, askTheRules: newerAsk });
    act(() => jest.advanceTimersByTime(AUTO_CONTINUE_DELAY_MS));
    expect(newerAsk).toHaveBeenCalledTimes(1);
  });

  it('does not auto-continue when the conversation is closed', () => {
    jest.useFakeTimers();
    const { rerender, props } = setup();
    rerender({ ...props, isThinking: true });
    rerender({ ...props, isThinking: false });
    act(() => jest.advanceTimersByTime(AUTO_CONTINUE_DELAY_MS * 2));
    expect(props.askTheRules).not.toHaveBeenCalled();
  });

  it('does not auto-continue when the user stops mid-answer', async () => {
    jest.useFakeTimers();
    const { result, rerender, props } = setup();
    await act(() => result.current.startConversation());
    props.askTheRules.mockClear();

    rerender({ ...props, isThinking: true });
    act(() => result.current.stopConversation());
    rerender({ ...props, isThinking: false });
    act(() => jest.advanceTimersByTime(AUTO_CONTINUE_DELAY_MS * 2));
    expect(props.askTheRules).not.toHaveBeenCalled();
  });

  it('does not auto-continue while already listening', async () => {
    jest.useFakeTimers();
    const { result, rerender, props } = setup();
    await act(() => result.current.startConversation());
    props.askTheRules.mockClear();

    rerender({ ...props, isThinking: true });
    rerender({ ...props, isThinking: false, isListening: true });
    act(() => jest.advanceTimersByTime(AUTO_CONTINUE_DELAY_MS * 2));
    expect(props.askTheRules).not.toHaveBeenCalled();
  });
});
