// ReelPilot mobile and web app. Author: Aryanmouli Cherupalli.
// Plain language creator helper: ideas bank and pipeline, hooks,
// script outlines, captions, posting schedule, analytics, repurpose
// plans, sponsorship deals, approval inbox, preference memory,
// reminders, follow ups and a daily briefing. Gemini governs general
// questions when a key is present; otherwise the app says plainly
// that it is in offline demo mode. It never posts, publishes, sends,
// contacts a brand, or buys anything.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { blankState, handle, ReelState } from '../lib/engine';
import { geminiAnswer } from '../lib/gemini';

const STORAGE_KEY = 'reelpilot-state-v1';
const KEY_STORAGE = 'reelpilot-gemini-key';
const CHIPS = ['briefing', 'ideas', 'schedule', 'help'];

interface Message {
  who: 'you' | 'reel';
  text: string;
}

export default function Home() {
  const [state, setState] = useState<ReelState>(blankState());
  const [messages, setMessages] = useState<Message[]>([
    {
      who: 'reel',
      text: 'Plan your next post in plain words. Try: add idea morning routine pillar habits.',
    },
  ]);
  const [input, setInput] = useState('');
  const [userKey, setUserKey] = useState('');
  const [mode, setMode] = useState('Offline demo mode');
  const scrollRef = useRef<any>(null);

  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(STORAGE_KEY);
        if (saved) setState({ ...blankState(), ...JSON.parse(saved) });
        const savedKey = await AsyncStorage.getItem(KEY_STORAGE);
        if (savedKey) {
          setUserKey(savedKey);
          setMode('Gemini live (your key)');
        }
      } catch {
        // first run, blank state is fine
      }
    })();
  }, []);

  const persist = async (next: ReelState) => {
    setState({ ...next });
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // storage unavailable, state still lives for this session
    }
  };

  const send = async (raw?: string) => {
    const command = (raw ?? input).trim();
    if (!command) return;
    setInput('');
    setMessages((prev) => [...prev, { who: 'you', text: command }]);

    const working = JSON.parse(JSON.stringify(state)) as ReelState;
    let result = handle(working, command, { mode: userKey ? 'live' : 'demo' });

    if (result.tool === 'demo') {
      const gemini = await geminiAnswer(command, working.preferences, userKey || undefined);
      if (gemini.mode === 'live' && gemini.text) {
        result = handle(working, command, { geminiAnswer: gemini.text, mode: 'live' });
        setMode('Gemini live');
      } else {
        setMode('Offline demo mode');
      }
    }

    await persist(result.state);
    setMessages((prev) => [...prev, { who: 'reel', text: result.reply }]);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
  };

  const voice = () => {
    if (Platform.OS === 'web') {
      const w = window as unknown as Record<string, unknown>;
      const Recognition = (w.SpeechRecognition || w.webkitSpeechRecognition) as
        | (new () => { onresult: (event: { results: { transcript: string }[][] }) => void; start: () => void })
        | undefined;
      if (Recognition) {
        const recognition = new Recognition();
        recognition.onresult = (event) => {
          const transcript = event.results[0][0].transcript;
          setInput(transcript);
          send(transcript);
        };
        recognition.start();
        return;
      }
    }
    setMessages((prev) => [
      ...prev,
      { who: 'reel', text: 'Voice input is not available here, so typed input stays on. Type your command below.' },
    ]);
  };

  const speakLast = () => {
    const last = [...messages].reverse().find((m) => m.who === 'reel');
    if (Platform.OS === 'web' && last && 'speechSynthesis' in window) {
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(last.text.slice(0, 300)));
    } else {
      setMessages((prev) => [
        ...prev,
        { who: 'reel', text: 'Voice output is not available here. The reply above is the full answer in text.' },
      ]);
    }
  };

  const saveKey = async (value: string) => {
    setUserKey(value);
    setMode(value.trim() ? 'Gemini live (your key)' : 'Offline demo mode');
    try {
      await AsyncStorage.setItem(KEY_STORAGE, value);
    } catch {
      // key stays in memory for this session only
    }
  };

  const pending = state.approvals.filter((a) => a.status === 'pending').length;
  const todayKey = new Date().toISOString().slice(0, 10);
  const openTasks = state.deals.filter((d) => d.status !== 'paid').length;
  const upcomingEvents = state.schedule.filter((e) => e.date >= todayKey).length;

  return (
    <View style={styles.screen}>
      <View style={styles.headerRow}>
        <View style={styles.mark}>
          <Text style={styles.markText}>RP</Text>
        </View>
        <View>
          <Text style={styles.title}>ReelPilot</Text>
          <Text style={styles.subtitle}>Plain words in. Your next post, planned.</Text>
        </View>
      </View>
      <Text style={styles.mode}>{mode}{pending ? `  ·  ${pending} approval${pending > 1 ? 's' : ''} waiting` : ''}</Text>

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{state.ideas.length}</Text>
          <Text style={styles.statLabel}>ideas</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{openTasks}</Text>
          <Text style={styles.statLabel}>pending deals</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{upcomingEvents}</Text>
          <Text style={styles.statLabel}>scheduled posts</Text>
        </View>
      </View>

      <View style={styles.chips}>
        {CHIPS.map((chip) => (
          <Pressable key={chip} style={styles.chip} onPress={() => send(chip)}>
            <Text style={styles.chipText}>{chip}</Text>
          </Pressable>
        ))}
      </View>

      <ScrollView ref={scrollRef} style={styles.chat} contentContainerStyle={styles.chatContent}>
        {messages.map((message, index) => (
          <View key={index} style={[styles.bubble, message.who === 'you' ? styles.you : styles.reel]}>
            <Text style={message.who === 'you' ? styles.youText : styles.reelText}>{message.text}</Text>
          </View>
        ))}
      </ScrollView>

      <View style={styles.row}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="add idea morning routine pillar habits"
          placeholderTextColor="#B79CED"
          multiline
        />
        <Pressable style={styles.voiceButton} onPress={voice}>
          <Text style={styles.voiceText}>Voice</Text>
        </Pressable>
        <Pressable style={styles.sendButton} onPress={() => send()}>
          <Text style={styles.sendText}>Send</Text>
        </Pressable>
      </View>
      <View style={styles.row}>
        <TextInput
          style={styles.keyInput}
          value={userKey}
          onChangeText={saveKey}
          placeholder="Paste your free Gemini key (optional, stays on this device)"
          placeholderTextColor="#B79CED"
          secureTextEntry
        />
        <Pressable style={styles.voiceButton} onPress={speakLast}>
          <Text style={styles.voiceText}>Speak</Text>
        </Pressable>
      </View>
      <Text style={styles.footer}>Built by Aryanmouli Cherupalli · MIT License</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#160B2E', padding: 20, paddingTop: 48 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  mark: {
    width: 54, height: 54, borderRadius: 16, backgroundColor: '#FFB020',
    alignItems: 'center', justifyContent: 'center',
  },
  markText: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 20, color: '#160B2E' },
  title: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 32, color: '#FFF7E6' },
  subtitle: { fontFamily: 'Inter_400Regular', fontSize: 14, color: '#D8C7FA', marginTop: 2 },
  mode: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#FFD166', marginTop: 12 },
  statsRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  statCard: {
    flex: 1, backgroundColor: '#241243', borderRadius: 14, padding: 12,
    borderWidth: 1, borderColor: '#3B1D6E', alignItems: 'center',
  },
  statNumber: { fontFamily: 'SpaceGrotesk_700Bold', fontSize: 22, color: '#FFB020' },
  statLabel: { fontFamily: 'Inter_400Regular', fontSize: 11, color: '#D8C7FA', marginTop: 2, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  chip: { backgroundColor: '#3B1D6E', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: '#FFF7E6' },
  chat: { flex: 1, marginTop: 14 },
  chatContent: { gap: 10, paddingBottom: 8 },
  bubble: { borderRadius: 16, padding: 12, maxWidth: '88%' },
  you: { backgroundColor: '#FFB020', alignSelf: 'flex-end' },
  reel: { backgroundColor: '#241243', alignSelf: 'flex-start', borderWidth: 1, borderColor: '#3B1D6E' },
  youText: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: '#160B2E' },
  reelText: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 20, color: '#FFF7E6' },
  row: { flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' },
  input: {
    flex: 1, backgroundColor: '#241243', color: '#FFF7E6', borderRadius: 14,
    paddingHorizontal: 14, paddingVertical: 12, fontFamily: 'Inter_400Regular', fontSize: 15,
    borderWidth: 1, borderColor: '#3B1D6E', maxHeight: 120,
  },
  keyInput: {
    flex: 1, backgroundColor: '#1D0F3D', color: '#FFF7E6', borderRadius: 14,
    paddingHorizontal: 14, paddingVertical: 10, fontFamily: 'Inter_400Regular', fontSize: 13,
    borderWidth: 1, borderColor: '#3B1D6E',
  },
  sendButton: { backgroundColor: '#FFB020', borderRadius: 14, paddingHorizontal: 18, paddingVertical: 12 },
  sendText: { fontFamily: 'Inter_700Bold', fontSize: 15, color: '#160B2E' },
  voiceButton: { backgroundColor: '#3B1D6E', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  voiceText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, color: '#FFF7E6' },
  footer: { fontFamily: 'Inter_400Regular', fontSize: 12, color: '#B79CED', textAlign: 'center', marginTop: 12 },
});
