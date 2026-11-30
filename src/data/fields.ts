export type FieldType = 'text' | 'number' | 'choice';

export interface FormField {
  id: string;
  label: string;
  hindiLabel: string;
  shortHindi: string;
  question: string;
  explanation: string;
  example?: string;
  type: FieldType;
  options?: string[];
  listen_for: string;
}

export const FIELDS: FormField[] = [
  {
    id: 'full_name',
    label: 'Full name',
    hindiLabel: 'पूरा नाम',
    shortHindi: 'नाम',
    question: 'आपका पूरा नाम क्या है?',
    explanation: 'जैसा आधार कार्ड या स्कूल के कागज़ पर लिखा है, वैसा पूरा नाम।',
    type: 'text',
    listen_for: 'Indian first and last names; ask to spell if unsure',
  },
  {
    id: 'father_name',
    label: "Father's name",
    hindiLabel: 'पिताजी का नाम',
    shortHindi: 'पिताजी का नाम',
    question: 'आपके पिताजी का नाम क्या है?',
    explanation:
      'पिताजी का पूरा नाम। अगर पिताजी नहीं हैं, तो माताजी या अभिभावक का नाम बता सकते हैं।',
    type: 'text',
    listen_for: 'Indian names; ask to spell if unsure',
  },
  {
    id: 'age',
    label: 'Age',
    hindiLabel: 'उम्र',
    shortHindi: 'उम्र',
    question: 'आपकी उम्र कितनी है?',
    explanation: 'आज की तारीख में आपकी पूरी की हुई उम्र, साल में।',
    type: 'number',
    listen_for: 'a number between 1 and 120',
  },
  {
    id: 'category',
    label: 'Category',
    hindiLabel: 'श्रेणी',
    shortHindi: 'श्रेणी',
    question: 'आप किस श्रेणी में आते हैं: सामान्य, ओबीसी, एससी या एसटी?',
    explanation:
      'ये आपके जाति प्रमाण पत्र में लिखी श्रेणी है। अगर प्रमाण पत्र नहीं है तो सामान्य चुनिए।',
    type: 'choice',
    options: ['General', 'OBC', 'SC', 'ST'],
    listen_for: 'सामान्य, जनरल, ओबीसी, एससी, एसटी',
  },
  {
    id: 'family_members',
    label: 'Family members',
    hindiLabel: 'परिवार के सदस्य',
    shortHindi: 'परिवार के सदस्य',
    question: 'आपके घर में कुल कितने लोग रहते हैं?',
    explanation: 'जो लोग एक ही रसोई का खाना खाते हैं, यानी बच्चे और बुज़ुर्ग भी गिनिए।',
    type: 'number',
    listen_for: 'a small number, usually 2 to 12',
  },
  {
    id: 'family_income',
    label: 'Annual family income',
    hindiLabel: 'सालाना पारिवारिक आय',
    shortHindi: 'आय',
    question: 'आपके परिवार की साल भर की कुल कमाई कितनी है?',
    explanation:
      'घर के सब लोग मिलकर साल भर में जितना कमाते हैं, सब जोड़कर। मज़दूरी, खेती, नौकरी, सब मिलाकर।',
    example: 'जैसे अस्सी हज़ार रुपये',
    type: 'number',
    listen_for: 'amounts like 50 thousand, 1 lakh, डेढ़ लाख; also approximate ranges',
  },
  {
    id: 'course',
    label: 'Course or class',
    hindiLabel: 'कक्षा या कोर्स',
    shortHindi: 'कक्षा/कोर्स',
    question: 'आप अभी किस कक्षा या कोर्स में पढ़ रहे हैं?',
    explanation: 'जैसे दसवीं, बारहवीं, बीए या बीकॉम। जो अभी चल रही है वो बताइए।',
    type: 'text',
    listen_for:
      'class 10th, 12th, BA, BCom, BSc, BBA, BCA, BTech, MA, MCom, MSc, MBA; ALWAYS confirm abbreviations letter by letter',
  },
  {
    id: 'last_marks',
    label: 'Last exam marks (%)',
    hindiLabel: 'पिछली परीक्षा के अंक (%)',
    shortHindi: 'अंक',
    question: 'पिछली परीक्षा में आपके कितने प्रतिशत अंक आए थे?',
    explanation: 'पिछली परीक्षा की मार्कशीट में जो कुल प्रतिशत लिखा है, वो।',
    type: 'number',
    listen_for: 'a number between 0 and 100',
  },
];

export const PREBUILT_VOICES = [
  { id: 'Kore', label: 'Kore (सौम्य)' },
  { id: 'Zephyr', label: 'Zephyr (सहज)' },
  { id: 'Puck', label: 'Puck (स्पष्ट)' },
  { id: 'Charon', label: 'Charon (शांत)' },
  { id: 'Fenrir', label: 'Fenrir (गंभीर)' },
] as const;

export type PrebuiltVoiceId = (typeof PREBUILT_VOICES)[number]['id'];

export type FormValues = Record<string, string>;

export interface FieldPayloadForAgent {
  id: string;
  label: string;
  question: string;
  explanation: string;
  example?: string;
  type: FieldType;
  options?: string[];
  listen_for: string;
}

export function toAgentFieldPayload(field: FormField): FieldPayloadForAgent {
  return {
    id: field.id,
    label: field.label,
    question: field.question,
    explanation: field.explanation,
    ...(field.example ? { example: field.example } : {}),
    type: field.type,
    ...(field.options ? { options: field.options } : {}),
    listen_for: field.listen_for,
  };
}

export interface ValidationResult {
  valid: boolean;
  normalized: string | null;
  error?: string;
}

export function validateFieldValue(
  field: FormField,
  rawValue: string | number | null | undefined,
): ValidationResult {
  if (rawValue === null || rawValue === undefined) {
    return { valid: false, normalized: null, error: 'Value cannot be empty' };
  }

  const trimmed = String(rawValue).trim();
  if (!trimmed) {
    return { valid: false, normalized: null, error: 'Value cannot be empty' };
  }

  if (field.type === 'number') {
    const cleaned = trimmed.replace(/,/g, '');
    const isStrictNumber =
      field.id === 'last_marks' ? /^\d+(\.\d+)?$/.test(cleaned) : /^\d+$/.test(cleaned);
    if (!isStrictNumber) {
      return {
        valid: false,
        normalized: null,
        error: 'Value must contain digits only',
      };
    }

    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) {
      return {
        valid: false,
        normalized: null,
        error: 'Value must be a valid number',
      };
    }

    if (field.id === 'age' && (parsed < 1 || parsed > 120)) {
      return {
        valid: false,
        normalized: null,
        error: 'Age must be between 1 and 120',
      };
    }

    if (field.id === 'last_marks' && (parsed < 0 || parsed > 100)) {
      return {
        valid: false,
        normalized: null,
        error: 'Last exam marks must be between 0 and 100',
      };
    }

    if (field.id === 'family_members' && (parsed < 1 || parsed > 50)) {
      return {
        valid: false,
        normalized: null,
        error: 'Family members must be between 1 and 50',
      };
    }

    if (parsed < 0) {
      return {
        valid: false,
        normalized: null,
        error: 'Value cannot be negative',
      };
    }

    return { valid: true, normalized: cleaned };
  }

  if (field.type === 'choice') {
    if (!field.options || !field.options.includes(trimmed)) {
      return {
        valid: false,
        normalized: null,
        error: `Value must be exactly one of: ${(field.options ?? []).join(', ')}`,
      };
    }
    return { valid: true, normalized: trimmed };
  }

  return { valid: true, normalized: trimmed };
}

export function formatDisplayValue(field: FormField, value: string): string {
  if (!value) return '—';
  if (field.type === 'number') {
    const num = Number(value);
    if (!Number.isFinite(num)) return value;
    const formatted = new Intl.NumberFormat('en-IN').format(num);
    if (field.id === 'last_marks') {
      return `${formatted}%`;
    }
    return formatted;
  }
  return value;
}
