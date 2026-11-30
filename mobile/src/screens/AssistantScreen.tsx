import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { assistantApi } from '../api/client';
import { colors } from '../theme';
import type { ChatMessage } from '../types/api';

export const AssistantScreen: React.FC = () => {
  const [prompts, setPrompts] = useState<string[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const loadInitial = useCallback(async () => {
    const [pRes, cRes] = await Promise.all([
      assistantApi.prompts(),
      assistantApi.conversations(),
    ]);
    setPrompts(pRes.data.prompts || []);
    if (cRes.data.length > 0) {
      const latestId = cRes.data[0].id;
      setConversationId(latestId);
      const mRes = await assistantApi.messages(latestId);
      setMessages(mRes.data);
    }
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const sendMessage = async (textToSend?: string) => {
    const msg = (textToSend ?? draft).trim();
    if (!msg || sending) return;
    if (!textToSend) setDraft('');
    setSending(true);
    setMessages((prev) => [
      ...prev,
      { id: `local-u-${Date.now()}`, role: 'user', content: msg, created_at: new Date().toISOString() },
    ]);
    try {
      const res = await assistantApi.sendChat(msg, conversationId);
      if (res.conversationId) setConversationId(res.conversationId);
      setMessages((prev) => [
        ...prev,
        {
          id: `local-a-${Date.now()}`,
          role: 'assistant',
          content: res.reply || 'No response received.',
          created_at: new Date().toISOString(),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `local-e-${Date.now()}`,
          role: 'assistant',
          content: 'Assistant unavailable. Check backend connection.',
          created_at: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.promptsBar}>
        {prompts.slice(0, 4).map((p) => (
          <Pressable key={p} style={styles.promptChip} onPress={() => void sendMessage(p)}>
            <Text style={styles.promptText}>{p}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView style={styles.messages} contentContainerStyle={styles.messagesContent}>
        {messages.map((m) => (
          <View
            key={m.id}
            style={[styles.bubble, m.role === 'user' ? styles.userBubble : styles.assistantBubble]}
          >
            <Text style={styles.roleLabel}>{m.role === 'user' ? 'You' : 'AI Assistant'}</Text>
            <Text style={styles.msgText}>{m.content}</Text>
          </View>
        ))}
        {sending ? <ActivityIndicator color={colors.primary} style={{ marginTop: 8 }} /> : null}
      </ScrollView>

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder="Ask about your clone, wardrobe, or reports..."
          placeholderTextColor={colors.muted}
        />
        <Pressable style={styles.sendBtn} onPress={() => void sendMessage()}>
          <Text style={styles.sendText}>Send</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  promptsBar: { maxHeight: 50, paddingHorizontal: 12, paddingVertical: 8 },
  promptChip: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginRight: 8,
  },
  promptText: { color: colors.primary, fontSize: 12 },
  messages: { flex: 1 },
  messagesContent: { padding: 14, gap: 10 },
  bubble: { borderRadius: 12, padding: 12, borderWidth: 1, borderColor: colors.border },
  userBubble: { backgroundColor: '#172554', alignSelf: 'flex-end', maxWidth: '85%' },
  assistantBubble: { backgroundColor: colors.card, alignSelf: 'flex-start', maxWidth: '92%' },
  roleLabel: { color: colors.muted, fontSize: 11, fontWeight: '700', marginBottom: 4 },
  msgText: { color: colors.text, fontSize: 14 },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  input: {
    flex: 1,
    backgroundColor: colors.bg,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  sendBtn: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  sendText: { color: colors.bg, fontWeight: '700' },
});
