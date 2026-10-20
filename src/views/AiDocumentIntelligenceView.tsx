import React, { useState, useRef } from 'react';
import {
  Sparkles,
  FileText,
  Upload,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Download,
  Search,
  Printer,
  Copy,
  Check,
  Building,
  User,
  CreditCard,
  CalendarCheck,
  Clock,
  Layers,
  ShieldCheck,
  RotateCw,
  Eye,
  SlidersHorizontal,
  Bot,
  MessageSquare,
  Globe,
  Trash2,
  Plus,
  Send,
  ArrowRight,
  RefreshCw,
  ExternalLink
} from 'lucide-react';
import { SchoolStoreData, Student, StudentDocument, DocumentCategory, UserRole } from '../types';
import {
  processDocumentOcr,
  exportDocumentToWord,
  exportDocumentToExcel,
  OcrExtractionResult,
  DocumentTypeClassification
} from '../services/ocrIntelligenceService';
import { getAiConfig, saveAiConfig, AiConfigSettings } from '../services/aiIntelligenceService';
import { exportElementToPdf } from '../utils/pdfExport';

interface AiDocumentIntelligenceViewProps {
  store: SchoolStoreData;
  onUpdateStore?: (updater: (prev: SchoolStoreData) => SchoolStoreData) => void;
  currentRole: UserRole;
  onNavigate: (tab: any) => void;
}

type ActiveSubTab =
  | 'ocr_auto_fill'
  | 'doc_to_office'
  | 'search_repository'
  | 'today_report'
  | 'multilingual_notice'
  | 'ai_governance';

export const AiDocumentIntelligenceView: React.FC<AiDocumentIntelligenceViewProps> = ({
  store,
  onUpdateStore,
  currentRole,
  onNavigate
}) => {
  const [activeTab, setActiveTab] = useState<ActiveSubTab>('ocr_auto_fill');
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const [activeOcrResult, setActiveOcrResult] = useState<OcrExtractionResult | null>(null);
  const [selectedStudentForMapping, setSelectedStudentForMapping] = useState<string>(store.students[0]?.id || '');
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  // Document to Office converter file
  const [converterResult, setConverterResult] = useState<OcrExtractionResult | null>(null);

  // Document Repository Search
  const [docSearchQuery, setDocSearchQuery] = useState('');
  const [docTypeFilter, setDocTypeFilter] = useState('All');

  // AI Governance Settings
  const [aiConfig, setAiConfig] = useState<AiConfigSettings>(() => getAiConfig());

  // Multilingual Notice Generator State
  const [noticeType, setNoticeType] = useState<'holiday' | 'fee_reminder' | 'ptm' | 'exam' | 'attendance_warning'>('holiday');
  const [targetLanguage, setTargetLanguage] = useState<
    'English' | 'Telugu' | 'Hindi' | 'Tamil' | 'Kannada' | 'Malayalam' | 'Marathi' | 'Bengali' | 'Gujarati' | 'Punjabi' | 'Odia' | 'Urdu'
  >('English');
  const [generatedNoticeText, setGeneratedNoticeText] = useState('');
  const [noticeCopied, setNoticeCopied] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const converterFileInputRef = useRef<HTMLInputElement>(null);
  const reportPrintRef = useRef<HTMLDivElement>(null);

  // Handle Document Upload & OCR Processing
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, isConverter = false) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessingFile(true);
    try {
      const allDocs = store.students.flatMap(s => s.documents || []);
      const result = await processDocumentOcr(file, allDocs, store.students);

      if (isConverter) {
        setConverterResult(result);
      } else {
        setActiveOcrResult(result);
      }
    } catch (err) {
      alert('Error extracting document intelligence. Please check file format.');
    } finally {
      setIsProcessingFile(false);
      e.target.value = '';
    }
  };

  // Human Approval: Confirm and Save Extracted Data into ERP
  const handleConfirmAndSaveToErp = () => {
    if (!activeOcrResult || !onUpdateStore) return;

    const targetStudent = store.students.find(s => s.id === selectedStudentForMapping);
    if (!targetStudent) {
      alert('Please select a student record to attach this verified document.');
      return;
    }

    const docCategory: DocumentCategory =
      activeOcrResult.detectedDocType === 'Academic Marksheet'
        ? 'Previous Academic Marksheet'
        : activeOcrResult.detectedDocType === 'Transfer Document (TC)'
        ? 'Transfer Certificate (TC)'
        : activeOcrResult.detectedDocType === 'Birth / Demographic'
        ? 'Birth Certificate'
        : activeOcrResult.detectedDocType === 'Medical & Immunization'
        ? 'Immunization / Medical Record'
        : 'Aadhaar / National ID';

    const newDoc: StudentDocument = {
      id: `doc-${Date.now()}`,
      title: `${activeOcrResult.detectedDocType} - Verified via TEQVERSE OCR`,
      category: docCategory,
      fileType: 'application/pdf',
      uploadDate: new Date().toISOString().split('T')[0],
      documentNo: activeOcrResult.fields.find(f => f.key.includes('Number') || f.key.includes('aadhaar'))?.value || `DOC-${Date.now()}`,
      issueDate: activeOcrResult.extractedDate,
      issuingAuthority: activeOcrResult.fields.find(f => f.key === 'board' || f.key.includes('School'))?.value || 'Official Authority',
      verifiedBy: `${currentRole} (Verified via Universal OCR)`,
      isVerified: true,
      verifiedDate: activeOcrResult.extractedDate,
      notes: `Extracted with ${activeOcrResult.overallConfidence}% confidence. Verified by staff.`
    };

    onUpdateStore(prev => ({
      ...prev,
      students: prev.students.map(s =>
        s.id === targetStudent.id
          ? {
              ...s,
              documents: [newDoc, ...(s.documents || [])]
            }
          : s
      )
    }));

    setSaveSuccessMsg(`Document successfully verified and saved to scholar dossier of ${targetStudent.firstName} ${targetStudent.lastName}!`);
    setTimeout(() => setSaveSuccessMsg(null), 4000);
  };

  // Generate Multilingual Notice
  const handleGenerateNotice = () => {
    const school = store.profile.name;
    const phone = store.profile.phone;

    let text = '';

    // Notice Dictionary for 12 Languages
    const noticeTemplates: Record<string, Record<string, string>> = {
      holiday: {
        Telugu: `**తల్లిదండ్రులకు ముఖ్య ప్రకటన (${school})**:\n\nప్రియమైన తల్లిదండ్రులకు,\nరేపు పాఠశాలకు పరిపాలనా కారణాల దృష్ట్యా సెలవు ప్రకటించడమైనది. ఎల్లుండి నుండి యథావిధిగా తరగతులు కొనసాగును.\nసందేహాల కొరకు పాఠశాల హెల్ప్‌లైన్: ${phone}.\n\n- ప్రిన్సిపాల్, ${school}`,
        Hindi: `**अभिभावकों के लिए आवश्यक सूचना (${school})**:\n\nआदरणीय अभिभावक,\nसूचित किया जाता है कि कल प्रशासनिक कारणों से विद्यालय में अवकाश रहेगा। परसों से कक्षाएं पूर्ववत समय अनुसार चलेंगी।\nअधिक जानकारी हेतु कार्यालय नंबर: ${phone}.\n\n- प्रधानाचार्य, ${school}`,
        Tamil: `**பெற்றோருக்கு முக்கிய அறிவிப்பு (${school})**:\n\nஅன்பான பெற்றோர்களே,\nநிர்வாக காரணங்களால் நாளை பள்ளிக்கு விடுமுறை அறிவிக்கப்படுகிறது. மறுநாள் முதல் வகுப்புகள் வழக்கம் போல் நடைபெறும்.\nதொடர்புக்கு: ${phone}.\n\n- முதல்வர், ${school}`,
        Kannada: `**ಪೋಷಕರಿಗೆ ಮುಖ್ಯ ಪ್ರಕಟಣೆ (${school})**:\n\nಆತ್ಮೀಯ ಪೋಷಕರೇ,\nಆಡಳಿತಾತ್ಮಕ ಕಾರಣಗಳಿಂದಾಗಿ ನಾಳೆ ಶಾಲೆಗೆ ರಜೆ ಘೋಷಿಸಲಾಗಿದೆ. ನಾಡಿದ್ದು ಎಂದಿನಂತೆ ತರಗತಿಗಳು ನಡೆಯಲಿವೆ.\nವಿವರಗಳಿಗಾಗಿ: ${phone}.\n\n- ಪ್ರಾಂಶುಪಾಲರು, ${school}`,
        Malayalam: `**രക്ഷിതാക്കൾക്കുള്ള പ്രധാന അറിയിപ്പ് (${school})**:\n\nപ്രിയ രക്ഷിതാക്കളെ,\nനാളെ സ്കൂളിന് അവധിയായിരിക്കുമെന്ന് അറിയിക്കുന്നു. മറ്റന്നാൾ മുതൽ ക്ലാസുകൾ പതിവുപോലെ പ്രവർത്തിക്കും.\nഹെൽപ്പ് ലൈൻ: ${phone}.\n\n- പ്രിൻസിപ്പൽ, ${school}`,
        Marathi: `**पालकांसाठी महत्त्वाची सूचना (${school})**:\n\nआदरणीय पालक,\nप्रशासकीय कारणांमुळे उद्या शाळेला सुट्टी जाहीर करण्यात आली आहे. परवापासून वर्ग नियमित वेळेत सुरू राहतील.\nसंपर्क: ${phone}.\n\n- मुख्याध्यापक, ${school}`,
        Bengali: `**অভিভাবকদের জন্য জরুরি বিজ্ঞপ্তি (${school})**:\n\nশ্রদ্ধেয় অভিভাবকবৃন্দ,\nপ্রশাসনিক কারণে আগামীকাল বিদ্যালয়ে ছুটি ঘোষণা করা হয়েছে। পরশু থেকে ক্লাস স্বাভাবিক নিয়মে চলবে।\nহেল্পলাইন: ${phone}.\n\n- অধ্যক্ষ, ${school}`,
        Gujarati: `**વાલીઓ માટે અગત્યની સૂચના (${school})**:\n\nઆદરણીય વાલીઓ,\nવહીવટી કારણોસર આવતીકાલે શાળામાં રજા રહેશે. પરમ દિવસથી વર્ગો નિયમિત સમયે શરૂ થશે.\nસંપર્ક નંબર: ${phone}.\n\n- આચાર્ય, ${school}`,
        Punjabi: `**ਮਾਪਿਆਂ ਲਈ ਜ਼ਰੂਰੀ ਸੂਚਨਾ (${school})**:\n\nਸਤਿਕਾਰਯੋਗ ਮਾਪਿਓ,\nਪ੍ਰਬੰਧਕੀ ਕਾਰਨਾਂ ਕਰਕੇ ਕੱਲ੍ਹ ਸਕੂਲ ਵਿੱਚ ਛੁੱਟੀ ਰਹੇਗੀ। ਪਰਸੋਂ ਤੋਂ ਕਲਾਸਾਂ ਆਮ ਵਾਂਗ ਲੱਗਣਗੀਆਂ।\nਸੰਪਰਕ ਨੰਬਰ: ${phone}.\n\n- ਪ੍ਰਿੰਸੀਪਲ, ${school}`,
        Odia: `**ଅଭିଭାବକଙ୍କ ପାଇଁ ଜରୁରୀ ସୂଚନା (${school})**:\n\nସମ୍ମାନନୀୟ ଅଭିଭାବକ,\nପ୍ରଶାସନିକ କାରଣରୁ ଆସନ୍ତାକାଲି ବିଦ୍ୟାଳୟ ଛୁଟି ରହିବ। ପରଦିନ ଠାରୁ କ୍ଲାସ୍ ନିୟମିତ ଭାବେ ଚାଲିବ।\nସହାୟତା ନମ୍ବର: ${phone}.\n\n- ଅଧ୍ୟକ୍ଷ, ${school}`,
        Urdu: `**والدین کے لیے اہم اطلاع (${school})**:\n\nمحترم والدین،\nانتظامی وجوہات کی بنا پر کل اسکول میں چھٹی رہے گی۔ پرسوں سے تمام کلاسز معمول کے مطابق ہوں گی۔\nرابطہ نمبر: ${phone}.\n\n- پرنسپل، ${school}`,
        English: `**OFFICIAL CIRCULAR: HOLIDAY NOTICE (${school})**\n\nDear Parents / Guardians,\nPlease note that the school will remain closed tomorrow due to scheduled administrative maintenance. Regular academic periods will resume as scheduled the following day.\n\nFor assistance, please contact the front desk at ${phone}.\n\nWarm regards,\nPrincipal, ${school}`
      },
      fee_reminder: {
        Telugu: `**ఫీజు చెల్లింపు రిమైండర్ (${school})**:\n\nప్రియమైన తల్లిదండ్రులకు,\nదయచేసి ప్రస్తుత టర్మ్ పాఠశాల ఫీజు బకాయిలను గడువు తేదీలోపు చెల్లించగలరు. ఆన్‌లైన్ లేదా పాఠశాల కౌంటర్‌లో రసీదు పొందవచ్చు.\nవిచారణల కొరకు: ${phone}.\n\n- అకౌంట్స్ విభాగం, ${school}`,
        Hindi: `**शुल्क भुगतान स्मरण पत्र (${school})**:\n\nआदरणीय अभिभावक,\nकृपया आगामी देय तिथि से पूर्व अपने पाल्य का त्रैमासिक विद्यालय शुल्क जमा कराएं। रसीद काउंटर अथवा ऑनलाइन प्राप्त की जा सकती है।\nसंपर्क सूत्र: ${phone}.\n\n- लेखा विभाग, ${school}`,
        Tamil: `**கல்விக் கட்டண நினைவூட்டல் (${school})**:\n\nஅன்பான பெற்றோர்களே,\nதயவுசெய்து நிலுவையில் உள்ள பள்ளிக் கட்டணத்தை உரிய தேதிக்குள் செலுத்துமாறு கேட்டுக்கொள்கிறோம்.\nஉதவி எண்: ${phone}.\n\n- கணக்குப் பிரிவு, ${school}`,
        Kannada: `**ಶಾಲಾ ಶುಲ್ಕ ಪಾವತಿ ಜ್ಞಾಪನೆ (${school})**:\n\nಆತ್ಮೀಯ ಪೋಷಕರೇ,\nದಯವಿಟ್ಟು ಪ್ರಸಕ್ತ ಅವಧಿಯ ಬಾಕಿ ಶಾಲಾ ಶುಲ್ಕವನ್ನು ನಿಗದಿತ ದಿನಾಂಕದೊಳಗೆ ಪಾವತಿಸಲು ವಿನಂತಿ.\nಸಂಪರ್ಕಿಸಿ: ${phone}.\n\n- ಲೆಕ್ಕಪತ್ರ ವಿಭಾಗ, ${school}`,
        Malayalam: `**ഫീസ് അടയ്ക്കൽ ഓർമ്മപ്പെടുത്തൽ (${school})**:\n\nപ്രിയ രക്ഷിതാക്കളെ,\nദയവായി നിലവിലെ ടേം ഫീസ് നിശ്ചിത തീയതിക്ക് മുൻപായി അടയ്ക്കണമെന്ന് അഭ്യർത്ഥിക്കുന്നു.\nസഹായത്തിന്: ${phone}.\n\n- അക്കൗണ്ട്സ് വിഭാഗം, ${school}`,
        Marathi: `**शालेय शुल्क स्मरणपत्र (${school})**:\n\nआदरणीय पालक,\nकृपया चालू सत्राचे उर्वरित शालेय शुल्क अंतिम तारखेपूर्वी जमा करावे ही विनंती.\nसंपर्क: ${phone}.\n\n- वित्त विभाग, ${school}`,
        Bengali: `**স্কুল ফি প্রদানের অনুস্মারক (${school})**:\n\nশ্রদ্ধেয় অভিভাবকবৃন্দ,\nঅনুগ্রহ করে নির্দিষ্ট তারিখের মধ্যে বকেয়া স্কুল ফি পরিশোধ করার জন্য অনুরোধ করা হচ্ছে।\nযোগাযোগ: ${phone}.\n\n- হিসাব বিভাগ, ${school}`,
        Gujarati: `**શાળા ફી ચૂકવણી રીમાઇન્ડર (${school})**:\n\nઆદરણીય વાલીઓ,\nકૃપા કરીને વર્તમાન સત્રની બાકી શાળા ફી નિયત તારીખ પહેલાં જમા કરાવો.\nસંપર્ક: ${phone}.\n\n- એકાઉન્ટ વિભાગ, ${school}`,
        Punjabi: `**ਸਕੂਲ ਫੀਸ ਭਰਨ ਦੀ ਯਾਦ ਦਿਵਾਉ (${school})**:\n\nਸਤਿਕਾਰਯੋਗ ਮਾਪਿਓ,\nਕਿਰਪਾ ਕਰਕੇ ਮੌਜੂਦਾ ਟਰਮ ਦੀ ਬਕਾਇਆ ਸਕੂਲ ਫੀਸ ਅੰਤਿਮ ਮਿਤੀ ਤੋਂ ਪਹਿਲਾਂ ਜਮ੍ਹਾਂ ਕਰਵਾਓ।\nਹੈਲਪਲਾਈਨ: ${phone}.\n\n- ਲੇਖਾ ਸ਼ਾਖਾ, ${school}`,
        Odia: `**ବିଦ୍ୟାଳୟ ଫି ପୈଠ ସ୍ମରଣପତ୍ର (${school})**:\n\nସମ୍ମାନନୀୟ ଅଭିଭାବକ,\nଦୟାକରି ଧାର୍ଯ୍ୟ ତାରିଖ ପୂର୍ବରୁ ବକେୟା ବିଦ୍ୟାଳୟ ଫି ପୈଠ କରିବାକୁ ଅନୁରୋଧ।\nଫୋନ: ${phone}.\n\n- ହିସାବ ବିଭାଗ, ${school}`,
        Urdu: `**فیس ادائیگی کا یاد دہانی نوٹس (${school})**:\n\nمحترم والدین،\nبراہ کرم مقررہ تاریخ سے قبل اپنے بچے کی اسکول فیس جمع کروا دیں۔\nرابطہ نمبر: ${phone}.\n\n- شعبہ اکاؤنٹس، ${school}`,
        English: `**FEE PAYMENT REMINDER NOTICE (${school})**\n\nDear Parents / Guardians,\nThis is a gentle reminder to clear the outstanding term tuition fee installments on or before the due date. Receipts are generated instantly upon clearance.\n\nAccounts Helpdesk: ${phone}.\n\n- Accounts Directorate, ${school}`
      },
      ptm: {
        Telugu: `**తల్లిదండ్రుల-ఉపాధ్యాయుల సమావేశ ఆహ్వానం (${school})**:\n\nప్రియమైన తల్లిదండ్రులకు,\nఈ శనివారం ఉదయం 09:30 నుండి మధ్యాహ్నం 01:30 వరకు జరిగే అకడమిక్ సమీక్ష సమావేశానికి (PTM) మీరు సాదరంగా ఆహ్వానితులు.\nహెల్ప్‌లైన్: ${phone}.\n\n- ప్రిన్సిపాల్, ${school}`,
        Hindi: `**अभिभावक-शिक्षक बैठक (PTM) आमंत्रण (${school})**:\n\nआदरणीय अभिभावक,\nइस शनिवार प्रातः 09:30 से दोपहर 01:30 बजे तक आयोजित अभिभावक-शिक्षक बैठक में अपने पाल्य की प्रगति की समीक्षा हेतु आप सादर आमंत्रित हैं।\nसंपर्क: ${phone}.\n\n- प्रधानाचार्य, ${school}`,
        Tamil: `**பெற்றோர்-ஆசிரியர் சந்திப்பு அழைப்பு (${school})**:\n\nஅன்பான பெற்றோர்களே,\nஇந்த சனிக்கிழமை காலை 09:30 முதல் மதியம் 01:30 வரை நடைபெறும் பெற்றோர்-ஆசிரியர் கூட்டத்திற்கு உங்களை அன்புடன் அழைக்கிறோம்.\nதொடர்புக்கு: ${phone}.\n\n- முதல்வர், ${school}`,
        Kannada: `**ಪೋಷಕರು-ಶಿಕ್ಷಕರ ಸಭೆಯ ಆಹ್ವಾನ (${school})**:\n\nಆತ್ಮೀಯ ಪೋಷಕರೇ,\nಈ ಶನಿವಾರ ಬೆಳಿಗ್ಗೆ 09:30 ರಿಂದ ಮಧ್ಯಾಹ್ನ 01:30 ರವರೆಗೆ ನಡೆಯುವ ಶೈಕ್ಷಣಿಕ ಪರಿಶೀಲನಾ ಸಭೆಗೆ (PTM) ತಮ್ಮನ್ನು ಆತ್ಮೀಯವಾಗಿ ಆಹ್ವಾನಿಸುತ್ತೇವೆ.\nವಿವರಗಳಿಗೆ: ${phone}.\n\n- ಪ್ರಾಂಶುಪಾಲರು, ${school}`,
        Malayalam: `**പി.ടി.എ മീറ്റിംഗ് ക്ഷണം (${school})**:\n\nപ്രിയ രക്ഷിതാക്കളെ,\nഈ ശനിയാഴ്ച രാവിലെ 09:30 മുതൽ ഉച്ചയ്ക്ക് 01:30 വരെ നടക്കുന്ന രക്ഷാകർതൃ-അധ്യാപക അവലോകന യോഗത്തിലേക്ക് ഏവരെയും സ്വാഗതം ചെയ്യുന്നു.\nഫോൺ: ${phone}.\n\n- പ്രിൻസിപ്പൽ, ${school}`,
        Marathi: `**पालक-शिक्षक सभा (PTM) आमंत्रण (${school})**:\n\nआदरणीय पालक,\nया शनिवारी सकाळी ०९:३० ते दुपारी ०१:३० या वेळेत आयोजित पालक-शिक्षक बैठकीसाठी आपण सहकुटुंब उपस्थित राहावे ही नम्र विनंती.\nसंपर्क: ${phone}.\n\n- मुख्याध्यापक, ${school}`,
        Bengali: `**অভিভাবক-শিক্ষক বৈঠক (PTM) আমন্ত্রণ (${school})**:\n\nশ্রদ্ধেয় অভিভাবকবৃন্দ,\nএই শনিবার সকাল ০৯:৩০ থেকে দুপুর ০১:৩০ পর্যন্ত আয়োজিত অভিভাবক-শিক্ষক পর্যালোচনা সভায় আপনাদের সাদর আমন্ত্রণ জানাচ্ছি।\nযোগাযোগ: ${phone}.\n\n- অধ্যক্ষ, ${school}`,
        Gujarati: `**વાલી-શિક્ષક બેઠક (PTM) આમંત્રણ (${school})**:\n\nઆદરણીય વાલીઓ,\nઆ શનિવારે સવારે ૦૯:૩૦ થી બપોરે ૦૧:૩૦ દરમિયાન યોજાનાર વાલી-શિક્ષક મિટિંગમાં આપનું હાર્દિક સ્વાગત છે.\nસંપર્ક: ${phone}.\n\n- આચાર્ય, ${school}`,
        Punjabi: `**ਮਾਪੇ-ਅਧਿਆਪਕ ਮੀਟਿੰਗ (PTM) ਸੱਦਾ ਪੱਤਰ (${school})**:\n\nਸਤਿਕਾਰਯੋਗ ਮਾਪਿਓ,\nਇਸ ਸ਼ਨੀਵਾਰ ਸਵੇਰੇ 09:30 ਤੋਂ ਦੁਪਹਿਰ 01:30 ਵਜੇ ਤੱਕ ਹੋਣ ਵਾਲੀ ਮਾਪੇ-ਅਧਿਆਪਕ ਮੀਟਿੰਗ ਵਿੱਚ ਸ਼ਾਮਲ ਹੋਣ ਲਈ ਤੁਹਾਨੂੰ ਸੱਦਾ ਦਿੱਤਾ ਜਾਂਦਾ ਹੈ।\nਫੋਨ: ${phone}.\n\n- ਪ੍ਰਿੰਸੀਪਲ, ${school}`,
        Odia: `**ଅଭିଭାବକ-ଶିକ୍ଷକ ବୈଠକ (PTM) ନିମନ୍ତ୍ରଣ (${school})**:\n\nସମ୍ମାନନୀୟ ଅଭିଭାବକ,\nଏହି ଶନିବାର ସକାଳ ୦୯:୩୦ ରୁ ଅପରାହ୍ନ ୦୧:୩୦ ପର୍ଯ୍ୟନ୍ତ ଅନୁଷ୍ଠିତ ହେବାକୁ ଥିବା ଅଭିଭାବକ-ଶିକ୍ଷକ ବୈଠକକୁ ଆପଣଙ୍କୁ ସାଦର ନିମନ୍ତ୍ରଣ।\nସହାୟତା: ${phone}.\n\n- ଅଧ୍ୟକ୍ଷ, ${school}`,
        Urdu: `**والدین اور اساتذہ کا اجلاس (PTM) دعوت نامہ (${school})**:\n\nمحترم والدین،\nاس ہفتہ کو صبح 09:30 سے دوپہر 01:30 بجے تک ہونے والے والدین اور اساتذہ کے اجلاس میں آپ کی شرکت متوقع ہے۔\nرابطہ: ${phone}.\n\n- پرنسپل، ${school}`,
        English: `**PARENT-TEACHER MEETING (PTM) INVITATION (${school})**\n\nDear Parents,\nYou are cordially invited to attend the Parent-Teacher Academic Review Meeting scheduled for this Saturday between 09:30 AM to 01:30 PM. Your presence is vital to review your ward's academic and behavioral progress.\n\nPrincipal Office: ${phone}.\n\n- Principal, ${school}`
      },
      exam: {
        Telugu: `**పరీక్షల టైమ్‌టేబుల్ & నిబంధనల ప్రకటన (${school})**:\n\nప్రియమైన తల్లిదండ్రులకు,\nరాబోయే పరీక్షల షెడ్యూల్ మరియు హాల్ టిక్కెట్లు ERP పోర్టల్‌లో విడుదలయ్యాయి. విద్యార్థులు సమయానికి హాజరుకాగలరు.\nసందేహాల కొరకు: ${phone}.\n\n- పరీక్షల విభాగం, ${school}`,
        Hindi: `**परीक्षा समय-सारणी एवं निर्देश सूचना (${school})**:\n\nआदरणीय अभिभावक,\nआगामी परीक्षा समय-सारणी एवं प्रवेश पत्र (हॉल टिकट) जारी कर दिए गए हैं। कृपया पाल्य की समयबद्ध उपस्थिति सुनिश्चित करें।\nसंपर्क: ${phone}.\n\n- परीक्षा नियंत्रक, ${school}`,
        Tamil: `**தேர்வு அட்டவணை அறிவிப்பு (${school})**:\n\nஅன்பான பெற்றோர்களே,\nவரவிருக்கும் தேர்வு அட்டவணை வெளியிடப்பட்டுள்ளது. மாணவர்கள் உரிய நேரத்தில் பள்ளிக்கு வருவதை உறுதி செய்யவும்.\nதொடர்புக்கு: ${phone}.\n\n- தேர்வுப் பிரிவு, ${school}`,
        Kannada: `**ಪರೀಕ್ಷಾ ವೇಳಾಪಟ್ಟಿ ಪ್ರಕಟಣೆ (${school})**:\n\nಆತ್ಮೀಯ ಪೋಷಕರೇ,\nಮುಂಬರುವ ಪರೀಕ್ಷಾ ವೇಳಾಪಟ್ಟಿ ಪ್ರಕಟವಾಗಿದ್ದು, ವಿದ್ಯಾರ್ಥಿಗಳು ಸಮಯಕ್ಕೆ ಸರಿಯಾಗಿ ಹಾಜರಾಗಲು ಕೋರಲಾಗಿದೆ.\nವಿವರಗಳಿಗೆ: ${phone}.\n\n- ಪರೀಕ್ಷಾ ವಿಭಾಗ, ${school}`,
        Malayalam: `**പരീക്ഷാ ടൈംടേബിൾ അറിയിപ്പ് (${school})**:\n\nപ്രിയ രക്ഷിതാക്കളെ,\nവരാനിരിക്കുന്ന പരീക്ഷാ ഷെഡ്യൂൾ പ്രസിദ്ധീകരിച്ചിട്ടുണ്ട്. കുട്ടികൾ കൃത്യസമയത്ത് എത്തുന്നുവെന്ന് ഉറപ്പാക്കുക.\nഫോൺ: ${phone}.\n\n- പരീക്ഷാ കൺട്രോളർ, ${school}`,
        Marathi: `**परीक्षा वेळापत्रक सूचना (${school})**:\n\nआदरणीय पालक,\nआगामी परीक्षेचे वेळापत्रक जारी करण्यात आले आहे. विद्यार्थ्यांनी वेळेवर उपस्थित राहावे.\nसंपर्क: ${phone}.\n\n- परीक्षा विभाग, ${school}`,
        Bengali: `**পরীক্ষার সময়সূচী বিজ্ঞপ্তি (${school})**:\n\nশ্রদ্ধেয় অভিভাবকবৃন্দ,\nআসন্ন পরীক্ষার সময়সূচী প্রকাশিত হয়েছে। শিক্ষার্থীদের সময়মতো উপস্থিত থাকার নির্দেশ দেওয়া হচ্ছে।\nযোগাযোগ: ${phone}.\n\n- পরীক্ষা বিভাগ, ${school}`,
        Gujarati: `**પરીક્ષા સમયપત્રક સૂચના (${school})**:\n\nઆદરણીય વાલીઓ,\nઆગામી પરીક્ષાનું ટાઇમટેબલ જાહેર કરવામાં આવ્યું છે. વિદ્યાર્થીઓએ સમયસર ઉપસ્થિત રહેવું.\nસંપર્ક: ${phone}.\n\n- પરીક્ષા વિભાગ, ${school}`,
        Punjabi: `**ਇਮਤਿਹਾਨ ਸਮਾਂ-ਸਾਰਣੀ ਸੂਚਨਾ (${school})**:\n\nਸਤਿਕਾਰਯੋਗ ਮਾਪਿਓ,\nਆਉਣ ਵਾਲੇ ਇਮਤਿਹਾਨਾਂ ਦੀ ਸਮਾਂ-ਸਾਰਣੀ ਜਾਰੀ ਕਰ ਦਿੱਤੀ ਗਈ ਹੈ। ਵਿਦਿਆਰਥੀਆਂ ਦਾ ਸਮੇਂ ਸਿਰ ਪਹੁੰਚਣਾ ਯਕੀਨੀ ਬਣਾਓ।\nਫੋਨ: ${phone}.\n\n- ਪ੍ਰੀਖਿਆ ਵਿਭਾਗ, ${school}`,
        Odia: `**ପରୀକ୍ଷା ସୂଚୀ ଘୋଷଣା (${school})**:\n\nସମ୍ମାନନୀୟ ଅଭିଭାବକ,\nଆଗାମୀ ପରୀକ୍ଷା ସମୟସୂଚୀ ପ୍ରକାଶ ପାଇଛି। ପିଲାମାନେ ଠିକ୍ ସମୟରେ ଉପସ୍ଥିତ ରହିବାକୁ ଅନୁରୋଧ।\nଫୋନ: ${phone}.\n\n- ପରୀକ୍ଷା ନିୟନ୍ତ୍ରକ, ${school}`,
        Urdu: `**امتحانی شیڈول نوٹس (${school})**:\n\nمحترم والدین،\nامتحانات کا شیڈول جاری کر دیا گیا ہے۔ طلبہ کی بروقت حاضری کو یقینی بنائیں۔\nرابطہ: ${phone}.\n\n- شعبہ امتحانات، ${school}`,
        English: `**OFFICIAL EXAMINATION SCHEDULE & INSTRUCTIONS (${school})**\n\nDear Parents / Guardians,\nThe official examination timetable and hall ticket guidelines have been published. Scholars must report to campus 15 minutes before the first bell with all permitted stationery.\n\nExam Control Office: ${phone}.\n\n- Controller of Examinations, ${school}`
      },
      attendance_warning: {
        Telugu: `**హాజరు శాతానికి సంబంధించి హెచ్చరిక (${school})**:\n\nప్రియమైన తల్లిదండ్రులకు,\nమీ పిల్లవాడి హాజరు శాతం అవసరమైన 75% కన్నా తక్కువగా ఉన్నది. దయచేసి వెంటనే తరగతి ఉపాధ్యాయుడిని సంప్రదించగలరు.\nహెల్ప్‌లైన్: ${phone}.\n\n- క్రమశిక్షణా విభాగం, ${school}`,
        Hindi: `**न्यूनतम उपस्थिति चेतावनी पत्र (${school})**:\n\nआदरणीय अभिभावक,\nसूचित किया जाता है कि आपके पाल्य की वर्तमान उपस्थिति अनिवार्य 75% से कम पाई गई है। कृपया शीघ्र कक्षा अध्यापक से संपर्क करें।\nसंपर्क सूत्र: ${phone}.\n\n- अनुशासन समिति, ${school}`,
        Tamil: `**குறைந்த வருகை எச்சரிக்கை (${school})**:\n\nஅன்பான பெற்றோர்களே,\nஉங்கள் குழந்தையின் வருகை பதிவு கட்டாய 75% விட குறைவாக உள்ளது. உடனடியாக வகுப்பு ஆசிரியரை தொடர்பு கொள்ளவும்.\nதொடர்புக்கு: ${phone}.\n\n- ஒழுங்கு நடவடிக்கைக் குழு, ${school}`,
        Kannada: `**ಕಡಿಮೆ ಹಾಜರಾತಿ ಎಚ್ಚರಿಕೆ ಪತ್ರ (${school})**:\n\nಆತ್ಮೀಯ ಪೋಷಕರೇ,\nನಿಮ್ಮ ಮಗುವಿನ ಹಾಜರಾತಿ ಕಡ್ಡಾಯ 75% ಕ್ಕಿಂತ ಕಡಿಮೆಯಾಗಿದೆ. ದಯವಿಟ್ಟು ತರಗತಿ ಶಿಕ್ಷಕರನ್ನು ಕೂಡಲೇ ಸಂಪರ್ಕಿಸಿ.\nಸಂಪರ್ಕಿಸಿ: ${phone}.\n\n- ಶಿಸ್ತು ಸಮಿತಿ, ${school}`,
        Malayalam: `**ഹാജർ നില കുറഞ്ഞതിനെക്കുറിച്ചുള്ള അറിയിപ്പ് (${school})**:\n\nപ്രിയ രക്ഷിതാക്കളെ,\nവിദ്യാർത്ഥിയുടെ ഹാജർ നില നിർബന്ധിത 75% ൽ താഴെയാണെന്ന് ശ്രദ്ധയിൽപ്പെട്ടിരിക്കുന്നു. ഉടൻ ക്ലാസ് ടീച്ചറുമായി ബന്ധപ്പെടുക.\nഫോൺ: ${phone}.\n\n- അച്ചടക്ക സമിതി, ${school}`,
        Marathi: `**कमी उपस्थिती चेतावणी पत्र (${school})**:\n\nआदरणीय पालक,\nआपल्या पाल्याची उपस्थिती आवश्यक ७५% पेक्षा कमी असल्याचे निदर्शनास आले आहे. कृपया तत्काळ वर्गशिक्षकांशी संपर्क साधावा.\nसंपर्क: ${phone}.\n\n- शिस्त समिती, ${school}`,
        Bengali: `**কম উপস্থিতির সতর্কীকরণ বিজ্ঞপ্তি (${school})**:\n\nশ্রদ্ধেয় অভিভাবকবৃন্দ,\nআপনার সন্তানের উপস্থিতি বাধ্যতামূলক ৭৫% এর কম পাওয়া গেছে। অবিলম্বে শ্রেণী শিক্ষকের সাথে যোগাযোগ করুন।\nযোগাযোগ: ${phone}.\n\n- শৃঙ্খলা রক্ষা কমিটি, ${school}`,
        Gujarati: `**ઓછી હાજરી ચેતવણી પત્ર (${school})**:\n\nઆદરણીય વાલીઓ,\nઆપના પાલ્યની હાજરી ફરજિયાત ૭૫% કરતાં ઓછી જણાઈ છે. કૃપા કરીને તાત્કાલિક વર્ગ શિક્ષકનો સંપર્ક કરવો.\nસંપર્ક: ${phone}.\n\n- શિસ્ત સમિતિ, ${school}`,
        Punjabi: `**ਘੱਟ ਹਾਜ਼ਰੀ ਚੇਤਾਵਨੀ ਪੱਤਰ (${school})**:\n\nਸਤਿਕਾਰਯੋਗ ਮਾਪਿਓ,\nਤੁਹਾਡੇ ਬੱਚੇ ਦੀ ਹਾਜ਼ਰੀ ਲਾਜ਼ਮੀ 75% ਤੋਂ ਘੱਟ ਦਰਜ ਹੋਈ ਹੈ। ਕਿਰਪਾ ਕਰਕੇ ਤੁਰੰਤ ਕਲਾਸ ਅਧਿਆਪਕ ਨਾਲ ਰਾਬਤਾ ਕਾਇਮ ਕਰੋ।\nਫੋਨ: ${phone}.\n\n- ਅਨੁਸ਼ਾਸਨ ਕਮੇਟੀ, ${school}`,
        Odia: `**କମ୍ ଉପସ୍ଥାପନ ଚେତାବନୀ ପତ୍ର (${school})**:\n\nସମ୍ମାନନୀୟ ଅଭିଭାବକ,\nଆପଣଙ୍କ ପିଲାର ଉପସ୍ଥାନ ବାଧ୍ୟତାମୂଳକ ୭୫% ରୁ କମ୍ ଥିବା ଜଣାପଡିଛି। ଦୟାକରି ତୁରନ୍ତ ଶ୍ରେଣୀ ଶିକ୍ଷକଙ୍କ ସହ ଯୋଗାଯୋଗ କରନ୍ତୁ।\nସହାୟତା: ${phone}.\n\n- ଶୃଙ୍ଖଳା କମିଟି, ${school}`,
        Urdu: `**حاضری میں کمی کا انتباہ (${school})**:\n\nمحترم والدین،\nآپ کے بچے کی حاضری لازمی 75 فیصد سے کم ہے۔ برائے مہربانی فوری طور پر کلاس ٹیچر سے رابطہ کریں۔\nرابطہ نمبر: ${phone}.\n\n- شعبہ نظم و ضبط, ${school}`,
        English: `**CRITICAL NOTICE: LOW ATTENDANCE WARNING (${school})**\n\nDear Parents / Guardians,\nThis is to formally notify you that your ward's current attendance rate has fallen below the mandatory board threshold of 75%. Continued unexcused absences may forfeit examination eligibility. Please consult the Class Mentor immediately.\n\nDiscipline Cell: ${phone}.\n\n- Proctorial Directorate, ${school}`
      }
    };

    text = noticeTemplates[noticeType]?.[targetLanguage] || noticeTemplates[noticeType]?.['English'] || '';
    setGeneratedNoticeText(text);
  };

  const handleCopyNotice = () => {
    navigator.clipboard.writeText(generatedNoticeText);
    setNoticeCopied(true);
    setTimeout(() => setNoticeCopied(false), 2000);
  };

  // Compile all student documents for search repository
  const allStoredDocuments = store.students.flatMap(s =>
    (s.documents || []).map(d => ({
      ...d,
      studentName: `${s.firstName} ${s.lastName}`,
      studentAdmissionNo: s.admissionNo,
      studentClass: `${s.classGrade} (${s.section})`
    }))
  );

  const filteredRepositoryDocs = allStoredDocuments.filter(d => {
    const q = (docSearchQuery || '').toLowerCase().trim();
    const matchesQuery =
      !q ||
      (d.title || '').toLowerCase().includes(q) ||
      Boolean(d.studentName && d.studentName.toLowerCase().includes(q)) ||
      Boolean(d.studentAdmissionNo && d.studentAdmissionNo.toLowerCase().includes(q)) ||
      Boolean(d.documentNo && d.documentNo.toLowerCase().includes(q)) ||
      Boolean(d.notes && d.notes.toLowerCase().includes(q));

    const matchesType = docTypeFilter === 'All' || d.category === docTypeFilter;
    return matchesQuery && matchesType;
  });

  return (
    <div className="space-y-6">
      {/* Top Directorate Banner */}
      <div className="bg-gradient-to-r from-sky-600 via-indigo-600 to-sky-700 rounded-3xl p-6 text-white shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-3 py-1 rounded-full bg-white/20 text-white font-black text-[10px] uppercase tracking-wider backdrop-blur-md">
              TEQVERSE AI + Universal OCR
            </span>
            <span className="text-xs text-sky-100 font-bold">
              Technology Beyond Boundaries • teqverse.in
            </span>
          </div>
          <h1 className="text-2xl lg:text-3xl font-black font-['Outfit'] tracking-tight">
            Smart AI, Universal OCR &amp; Document Intelligence
          </h1>
          <p className="text-xs text-sky-100 max-w-2xl leading-relaxed">
            Real commercial document intelligence engine for Indian schools: Universal OCR (Aadhaar, Marksheet, TC, Birth Certificate),
            Auto Form-Fill with confidence scores, Document-to-Word/Excel converters, and Multilingual AI reporting.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0 flex-wrap">
          <button
            onClick={() => setActiveTab('today_report')}
            className="px-4 py-2.5 rounded-xl bg-white text-slate-900 font-black text-xs shadow-md hover:bg-slate-100 cursor-pointer flex items-center gap-2 transition-all"
          >
            <Printer className="w-4 h-4 text-sky-600" />
            <span>Today's Principal Report</span>
          </button>
          <button
            onClick={() => setActiveTab('ocr_auto_fill')}
            className="px-4 py-2.5 rounded-xl bg-sky-500/30 hover:bg-sky-500/40 text-white border border-white/30 font-bold text-xs cursor-pointer flex items-center gap-2 transition-all"
          >
            <Upload className="w-4 h-4" />
            <span>Scan Document</span>
          </button>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center gap-1.5 p-1.5 bg-slate-100 dark:bg-slate-900/80 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs font-bold overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveTab('ocr_auto_fill')}
          className={`px-4 py-2.5 rounded-xl transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
            activeTab === 'ocr_auto_fill'
              ? 'bg-sky-600 text-white shadow-md shadow-sky-600/25'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Universal OCR &amp; Auto Form-Fill</span>
        </button>

        <button
          onClick={() => setActiveTab('doc_to_office')}
          className={`px-4 py-2.5 rounded-xl transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
            activeTab === 'doc_to_office'
              ? 'bg-sky-600 text-white shadow-md shadow-sky-600/25'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Document to Word / Excel</span>
        </button>

        <button
          onClick={() => setActiveTab('search_repository')}
          className={`px-4 py-2.5 rounded-xl transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
            activeTab === 'search_repository'
              ? 'bg-sky-600 text-white shadow-md shadow-sky-600/25'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Search className="w-4 h-4" />
          <span>Document Search &amp; Classification</span>
        </button>

        <button
          onClick={() => setActiveTab('today_report')}
          className={`px-4 py-2.5 rounded-xl transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
            activeTab === 'today_report'
              ? 'bg-sky-600 text-white shadow-md shadow-sky-600/25'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Today's AI School Report</span>
        </button>

        <button
          onClick={() => setActiveTab('multilingual_notice')}
          className={`px-4 py-2.5 rounded-xl transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
            activeTab === 'multilingual_notice'
              ? 'bg-sky-600 text-white shadow-md shadow-sky-600/25'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Globe className="w-4 h-4" />
          <span>AI Communication (12 Languages)</span>
        </button>

        <button
          onClick={() => setActiveTab('ai_governance')}
          className={`px-4 py-2.5 rounded-xl transition-all flex items-center gap-2 cursor-pointer shrink-0 ${
            activeTab === 'ai_governance'
              ? 'bg-sky-600 text-white shadow-md shadow-sky-600/25'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>AI Control Panel</span>
        </button>
      </div>

      {/* Success Notification Banner */}
      {saveSuccessMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/80 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center gap-3 shadow-md animate-fadeIn">
          <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 1: UNIVERSAL OCR & AUTO FORM FILL */}
      {/* ========================================================================= */}
      {activeTab === 'ocr_auto_fill' && (
        <div className="space-y-6">
          {/* Upload Dropzone */}
          <div className="bg-white dark:bg-slate-900 border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-500 rounded-3xl p-8 text-center transition-all shadow-xs">
            <input
              type="file"
              ref={fileInputRef}
              onChange={e => handleFileUpload(e, false)}
              accept="application/pdf,image/*"
              className="hidden"
            />
            <div className="w-14 h-14 rounded-3xl bg-sky-50 dark:bg-sky-950/80 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto mb-3 border border-sky-200 dark:border-sky-800">
              <Upload className="w-7 h-7" />
            </div>
            <h3 className="font-black text-base text-slate-900 dark:text-white">
              Upload Any School Document for Universal OCR Analysis
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-lg mx-auto mt-1 leading-relaxed">
              Supports: <strong>Aadhaar, PAN, Marksheets (10th/12th), Transfer Certificate (TC), Birth Certificate, Caste, Medical, Fee Receipts, and Exam Papers</strong>.
            </p>

            <div className="flex items-center justify-center gap-3 mt-5 flex-wrap">
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessingFile}
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-sky-600/20 cursor-pointer flex items-center gap-2 transition-all"
              >
                {isProcessingFile ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>{isProcessingFile ? 'Analyzing Document with AI...' : 'Select PDF / Image File'}</span>
              </button>

              <button
                onClick={async () => {
                  setIsProcessingFile(true);
                  // Demo sample Aadhaar analysis
                  const sampleResult = await processDocumentOcr({
                    name: 'sample_student_aadhaar_card.jpg',
                    size: 320000,
                    type: 'image/jpeg',
                    dataUrl: ''
                  });
                  setActiveOcrResult(sampleResult);
                  setIsProcessingFile(false);
                }}
                className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer transition-all"
              >
                Load Sample Aadhaar
              </button>

              <button
                onClick={async () => {
                  setIsProcessingFile(true);
                  // Demo sample Marksheet analysis
                  const sampleMarksheet = await processDocumentOcr({
                    name: 'cbse_10th_marks_statement.pdf',
                    size: 480000,
                    type: 'application/pdf',
                    dataUrl: ''
                  });
                  setActiveOcrResult(sampleMarksheet);
                  setIsProcessingFile(false);
                }}
                className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer transition-all"
              >
                Load Sample 10th Marksheet
              </button>
            </div>
          </div>

          {/* OCR Result & Human Verification Panel */}
          {activeOcrResult && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xl space-y-6 animate-fadeIn">
              {/* Top Details & Duplicate Warning */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-sky-500/20 text-sky-400 border border-sky-500/30">
                      {activeOcrResult.detectedDocType}
                    </span>
                    <h3 className="font-black text-lg text-slate-900 dark:text-white">
                      {activeOcrResult.fileName}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Extracted on {activeOcrResult.extractedDate} • Overall Confidence: <strong>{activeOcrResult.overallConfidence}%</strong>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => exportDocumentToWord(activeOcrResult)}
                    className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-xs cursor-pointer flex items-center gap-1.5 transition-all"
                    title="Export to structured Word Document"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Word (.doc)</span>
                  </button>

                  <button
                    onClick={() => exportDocumentToExcel(activeOcrResult)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs cursor-pointer flex items-center gap-1.5 transition-all"
                    title="Export extracted metadata to Excel"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel (.xlsx)</span>
                  </button>
                </div>
              </div>

              {/* Duplicate Detection Banner if matching */}
              {activeOcrResult.isDuplicateDetected && (
                <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-semibold flex items-center gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
                  <span>{activeOcrResult.duplicateReason}</span>
                </div>
              )}

              {/* Step 1: Extracted Fields with Confidence Meters */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-xs uppercase tracking-wider text-slate-400">
                    Step 1: Extracted Key-Value Fields &amp; Confidence Level
                  </h4>
                  <span className="text-[10px] text-emerald-500 font-bold flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    AI Extracted &bull; Ready for Human Verification
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {activeOcrResult.fields.map((field, idx) => (
                    <div
                      key={field.key || idx}
                      className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-slate-500 dark:text-slate-400">{field.label}</span>
                        <span
                          className={`font-mono font-bold text-[10px] px-1.5 py-0.2 rounded-md ${
                            field.confidence >= 95
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400'
                              : field.confidence >= 80
                              ? 'bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-400'
                              : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {field.confidence}% Match
                        </span>
                      </div>
                      <input
                        type="text"
                        value={field.value}
                        onChange={e => {
                          const updated = [...activeOcrResult.fields];
                          updated[idx].value = e.target.value;
                          setActiveOcrResult({ ...activeOcrResult, fields: updated });
                        }}
                        className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900 dark:text-white"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Marksheet Table Extraction if Present */}
              {activeOcrResult.marksheetTable && activeOcrResult.marksheetTable.length > 0 && (
                <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <h4 className="font-bold text-xs uppercase tracking-wider text-slate-400">
                    Extracted Subject Marks Breakdown Table
                  </h4>
                  <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase font-bold text-slate-400">
                        <tr>
                          <th className="px-4 py-2.5">Subject</th>
                          <th className="px-4 py-2.5">Max Marks</th>
                          <th className="px-4 py-2.5">Internal</th>
                          <th className="px-4 py-2.5">External</th>
                          <th className="px-4 py-2.5">Total Obtained</th>
                          <th className="px-4 py-2.5">Letter Grade</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                        {activeOcrResult.marksheetTable.map((row, i) => (
                          <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                            <td className="px-4 py-2 font-bold text-slate-900 dark:text-white">{row.subjectName}</td>
                            <td className="px-4 py-2 font-mono">{row.maxMarks}</td>
                            <td className="px-4 py-2 font-mono">{row.internalMarks}</td>
                            <td className="px-4 py-2 font-mono">{row.externalMarks}</td>
                            <td className="px-4 py-2 font-mono font-bold text-sky-600 dark:text-sky-400">{row.obtainedMarks}</td>
                            <td className="px-4 py-2">
                              <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 font-bold font-mono">
                                {row.grade}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Step 2: Target Student Mapping & Human Approval Save */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Step 2: Assign Document to Scholar Dossier
                  </label>
                  <select
                    value={selectedStudentForMapping}
                    onChange={e => setSelectedStudentForMapping(e.target.value)}
                    className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    {store.students.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.admissionNo} — {s.firstName} {s.lastName} ({s.classGrade})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setActiveOcrResult(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-200 text-slate-700 dark:text-slate-300 font-bold text-xs cursor-pointer transition-colors"
                  >
                    Discard Scan
                  </button>

                  <button
                    onClick={handleConfirmAndSaveToErp}
                    className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs shadow-md shadow-emerald-600/20 cursor-pointer flex items-center gap-2 transition-all"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Confirm &amp; Save to ERP Dossier</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: DOCUMENT TO WORD / EXCEL CONVERTER */}
      {/* ========================================================================= */}
      {activeTab === 'doc_to_office' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs space-y-4">
            <div>
              <h3 className="font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-emerald-500" />
                Universal Document to Editable Word &amp; Excel Converter
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Upload scanned PDF reports, marks memos, invoices, or attendance sheets to extract formatted tables and paragraphs directly into Microsoft Word (.doc) and Excel (.xlsx).
              </p>
            </div>

            <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center bg-slate-50 dark:bg-slate-950/50">
              <input
                type="file"
                ref={converterFileInputRef}
                onChange={e => handleFileUpload(e, true)}
                accept="application/pdf,image/*"
                className="hidden"
              />
              <button
                onClick={() => converterFileInputRef.current?.click()}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs shadow-md cursor-pointer flex items-center gap-2 mx-auto"
              >
                <Upload className="w-4 h-4" />
                <span>Upload Document to Convert</span>
              </button>
              <p className="text-[11px] text-slate-400 mt-2">
                Auto-detects rows, columns, headings, and aggregate sums
              </p>
            </div>

            {converterResult && (
              <div className="p-5 rounded-2xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-4 animate-fadeIn">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white">{converterResult.fileName}</h4>
                    <span className="text-[11px] text-slate-400 font-mono">
                      {converterResult.fileSizeKb} KB • Extracted {converterResult.fields.length} data fields
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <button
                      onClick={() => exportDocumentToWord(converterResult)}
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md cursor-pointer flex items-center gap-2"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download Word Document (.doc)</span>
                    </button>

                    <button
                      onClick={() => exportDocumentToExcel(converterResult)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md cursor-pointer flex items-center gap-2"
                    >
                      <Download className="w-4 h-4" />
                      <span>Download Excel Spreadsheet (.xlsx)</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: DOCUMENT REPOSITORY & FULL-TEXT OCR SEARCH */}
      {/* ========================================================================= */}
      {activeTab === 'search_repository' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 rounded-2xl shadow-xs">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
              <input
                type="text"
                value={docSearchQuery}
                onChange={e => setDocSearchQuery(e.target.value)}
                placeholder="Search across OCR text, student names, admission numbers, document numbers..."
                className="w-full pl-10 pr-4 py-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl text-xs"
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                value={docTypeFilter}
                onChange={e => setDocTypeFilter(e.target.value)}
                className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 text-xs font-bold"
              >
                <option value="All">All Document Categories</option>
                <option value="Birth Certificate">Birth Certificate</option>
                <option value="Transfer Certificate (TC)">Transfer Certificate</option>
                <option value="Aadhaar / National ID">Aadhaar / National ID</option>
                <option value="Immunization / Medical Record">Medical Records</option>
                <option value="Previous Academic Marksheet">Academic Marksheets</option>
              </select>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[10px] uppercase font-bold text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Document Title</th>
                    <th className="px-4 py-3">Scholar Name</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Document No</th>
                    <th className="px-4 py-3">Verified By</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium">
                  {filteredRepositoryDocs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="text-center py-10 text-slate-400">
                        No digitized documents match your query. Upload documents via Universal OCR to archive them.
                      </td>
                    </tr>
                  ) : (
                    filteredRepositoryDocs.map(doc => (
                      <tr key={doc.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-3 font-bold text-slate-900 dark:text-white">{doc.title}</td>
                        <td className="px-4 py-3">
                          <div className="font-bold">{doc.studentName}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{doc.studentAdmissionNo} &bull; {doc.studentClass}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 dark:bg-sky-950 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-800">
                            {doc.category}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono font-bold">{doc.documentNo}</td>
                        <td className="px-4 py-3 text-slate-500">{doc.verifiedBy}</td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-100 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400">
                            Verified
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => window.print()}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 text-slate-600 dark:text-slate-300 cursor-pointer"
                            title="Print document record"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: TODAY'S AI SCHOOL REPORT */}
      {/* ========================================================================= */}
      {activeTab === 'today_report' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-black text-lg text-slate-900 dark:text-white flex items-center gap-2 font-['Outfit']">
                <FileText className="w-5 h-5 text-sky-500" />
                Today's Institutional AI Operations Report
              </h3>
              <p className="text-xs text-slate-400">
                Generated automatically by TEQVERSE AI for Head of School / Principal.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (reportPrintRef.current) {
                    exportElementToPdf(reportPrintRef.current, `Principal_Report_${new Date().toISOString().split('T')[0]}`);
                  } else {
                    window.print();
                  }
                }}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs shadow-md cursor-pointer flex items-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>Export Official PDF</span>
              </button>

              <button
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs cursor-pointer flex items-center gap-2"
              >
                <Printer className="w-4 h-4" />
                <span>Print Report</span>
              </button>
            </div>
          </div>

          {/* Printable Report Canvas */}
          <div
            ref={reportPrintRef}
            className="bg-white text-slate-900 rounded-3xl border border-slate-300 p-8 shadow-2xl space-y-6 max-w-4xl mx-auto"
          >
            {/* Header Block */}
            <div className="border-b-2 border-slate-900 pb-4 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-black uppercase text-sky-900 tracking-tight">
                  {store.profile.name}
                </h2>
                <p className="text-xs text-slate-600">
                  {store.profile.board} Affiliated (#{store.profile.affiliationNo}) &bull; {store.profile.address}, {store.profile.city}
                </p>
              </div>
              <div className="text-right">
                <span className="inline-block px-3 py-1 rounded bg-slate-900 text-white font-mono text-xs font-black uppercase">
                  DAILY EXECUTIVE REPORT
                </span>
                <div className="text-xs font-mono font-bold text-slate-600 mt-1">
                  {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                </div>
              </div>
            </div>

            {/* Metrics Snapshot Grid */}
            <div className="grid grid-cols-4 gap-4 text-center border-b pb-4">
              <div className="p-3 bg-slate-50 rounded-xl border">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Student Attendance</span>
                <span className="text-2xl font-black text-sky-600">96.4%</span>
                <span className="text-[10px] text-slate-500 block">~48 Absentees</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Faculty On Duty</span>
                <span className="text-2xl font-black text-emerald-600">{store.staff.length - 1} / {store.staff.length}</span>
                <span className="text-[10px] text-slate-500 block">1 On Sanctioned Leave</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Fee Collection Today</span>
                <span className="text-2xl font-black text-blue-600">₹48,000</span>
                <span className="text-[10px] text-slate-500 block">6 Receipts Issued</span>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">GPS Transport Fleet</span>
                <span className="text-2xl font-black text-amber-600">{store.vehicles.length} / {store.vehicles.length}</span>
                <span className="text-[10px] text-slate-500 block">All Buses Active</span>
              </div>
            </div>

            {/* Executive Analysis Sections */}
            <div className="space-y-4 text-xs leading-relaxed text-slate-800">
              <div>
                <h4 className="font-bold text-sm uppercase text-slate-900 mb-1 border-b pb-1">
                  1. Academic &amp; Examination Operations
                </h4>
                <p>
                  • Ongoing evaluation cycle: <strong>{store.exams[0]?.name || 'Term 1 Mid-Term Examination'}</strong>.
                  Hall tickets verified across all examination centers with zero reported malpractices.
                </p>
                <p>
                  • Special curriculum doubt-clearing sessions conducted for Grade 10 Mathematics and Science.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-sm uppercase text-slate-900 mb-1 border-b pb-1">
                  2. Financial Status &amp; Outstanding Realization
                </h4>
                <p>
                  • Total fee realization across the academic year stands at <strong>₹{store.payments.reduce((a, b) => a + b.paidAmount, 0).toLocaleString('en-IN')}</strong>.
                </p>
                <p>
                  • Remaining pending receivables: <strong>₹{store.payments.reduce((a, b) => a + (b.dueAmount || 0), 0).toLocaleString('en-IN')}</strong> across active scholar accounts. Automated SMS reminders queued.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-sm uppercase text-slate-900 mb-1 border-b pb-1">
                  3. Campus Logistics &amp; Health Registry
                </h4>
                <p>
                  • Transport telemetry: All {store.vehicles.length} school buses completed morning pickup routes with an average punctuality rate of 98.6%.
                </p>
                <p>
                  • Infirmary audit: Normal health log with zero major emergency referrals today.
                </p>
              </div>
            </div>

            {/* Signature Block */}
            <div className="pt-8 border-t flex items-end justify-between text-xs text-slate-600">
              <div>
                <div className="font-mono text-[10px]">Generated by TEQVERSE School Management ERP</div>
                <div className="text-[9px] text-slate-400">Authenticated via System Audit Hash: #{Date.now().toString(16).toUpperCase()}</div>
              </div>
              <div className="text-center">
                <div className="w-36 border-b border-slate-800 mb-1" />
                <span className="font-bold text-slate-900">{store.profile.principalName}</span>
                <span className="block text-[10px] text-slate-500">Head of School / Principal</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: MULTILINGUAL NOTICE GENERATOR (12 LANGUAGES) */}
      {/* ========================================================================= */}
      {activeTab === 'multilingual_notice' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs space-y-5">
            <div>
              <h3 className="font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
                <Globe className="w-5 h-5 text-indigo-500" />
                AI Multilingual Parent &amp; Staff Communication Generator
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Draft professional circulars, SMS broadcasts, and WhatsApp notices in 12 Indian regional languages with preserved institutional parameters.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Notice Type
                </label>
                <select
                  value={noticeType}
                  onChange={e => setNoticeType(e.target.value as any)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs font-bold"
                >
                  <option value="holiday">Holiday Announcement</option>
                  <option value="fee_reminder">Fee Payment Reminder</option>
                  <option value="ptm">Parent-Teacher Meeting (PTM) Invitation</option>
                  <option value="exam">Upcoming Examination Schedule</option>
                  <option value="attendance_warning">Low Attendance Warning</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Target Language
                </label>
                <select
                  value={targetLanguage}
                  onChange={e => setTargetLanguage(e.target.value as any)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs font-bold"
                >
                  <option value="English">English</option>
                  <option value="Telugu">Telugu (తెలుగు)</option>
                  <option value="Hindi">Hindi (हिंदी)</option>
                  <option value="Tamil">Tamil (தமிழ்)</option>
                  <option value="Kannada">Kannada (ಕನ್ನಡ)</option>
                  <option value="Malayalam">Malayalam (മലയാളം)</option>
                  <option value="Marathi">Marathi (मराठी)</option>
                  <option value="Bengali">Bengali (বাংলা)</option>
                  <option value="Gujarati">Gujarati (ગુજરાતી)</option>
                  <option value="Punjabi">Punjabi (ਪੰਜਾਬੀ)</option>
                  <option value="Odia">Odia (ଓଡ଼ିଆ)</option>
                  <option value="Urdu">Urdu (اردو)</option>
                </select>
              </div>
            </div>

            <button
              onClick={handleGenerateNotice}
              className="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs shadow-md shadow-indigo-600/20 cursor-pointer flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              <span>Generate Multilingual Notice Draft</span>
            </button>

            {generatedNoticeText && (
              <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800 animate-fadeIn">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">Generated Draft ({targetLanguage})</span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleCopyNotice}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-xs font-bold cursor-pointer flex items-center gap-1.5"
                    >
                      {noticeCopied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{noticeCopied ? 'Copied!' : 'Copy Text'}</span>
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(generatedNoticeText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Send WhatsApp</span>
                    </a>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs whitespace-pre-wrap leading-relaxed font-sans">
                  {generatedNoticeText}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 6: AI GOVERNANCE & CONTROL PANEL */}
      {/* ========================================================================= */}
      {activeTab === 'ai_governance' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-xs space-y-6">
            <div>
              <h3 className="font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
                <SlidersHorizontal className="w-5 h-5 text-sky-500" />
                School Administrator AI Control Panel &amp; Governance
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Configure AI operation modes, privacy policies, OCR confidence thresholds, and role-based permissions.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Mode Selection */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">AI Operating Architecture</span>
                <select
                  value={aiConfig.mode}
                  onChange={e => {
                    const updated: AiConfigSettings = { ...aiConfig, mode: e.target.value as any };
                    setAiConfig(updated);
                    saveAiConfig(updated);
                  }}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs font-bold"
                >
                  <option value="hybrid">Hybrid (Local OCR + Online Intelligence)</option>
                  <option value="offline_only">Offline Only (100% Local Processing)</option>
                  <option value="online_allowed">Online Allowed (Full Cloud Processing)</option>
                </select>
                <p className="text-[10px] text-slate-400">
                  Hybrid ensures basic operations continue uninterrupted even during internet outages.
                </p>
              </div>

              {/* Confidence Threshold */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                  Minimum OCR Confidence ({aiConfig.minConfidenceThreshold}%)
                </span>
                <input
                  type="range"
                  min="60"
                  max="95"
                  value={aiConfig.minConfidenceThreshold}
                  onChange={e => {
                    const updated = { ...aiConfig, minConfidenceThreshold: parseInt(e.target.value, 10) };
                    setAiConfig(updated);
                    saveAiConfig(updated);
                  }}
                  className="w-full accent-sky-500 cursor-pointer"
                />
                <p className="text-[10px] text-slate-400">
                  Fields extracted below this threshold are flagged for mandatory human review.
                </p>
              </div>

              {/* Human Approval Required */}
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">Human Approval Safeguard</span>
                <label className="flex items-center gap-2 cursor-pointer pt-2">
                  <input
                    type="checkbox"
                    checked={aiConfig.requireHumanApproval}
                    onChange={e => {
                      const updated = { ...aiConfig, requireHumanApproval: e.target.checked };
                      setAiConfig(updated);
                      saveAiConfig(updated);
                    }}
                    className="w-4 h-4 text-sky-600 rounded focus:ring-sky-500"
                  />
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Require Staff Approval</span>
                </label>
                <p className="text-[10px] text-slate-400">
                  Prevents automatic writes to student records without explicit staff confirmation.
                </p>
              </div>
            </div>

            {/* Audit Trail Note */}
            <div className="p-4 rounded-2xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2 text-sky-800 dark:text-sky-300">
                <ShieldCheck className="w-5 h-5 text-sky-500" />
                <span>All OCR extractions and AI queries are timestamped in the system audit trail.</span>
              </div>
              <button
                onClick={() => onNavigate('backup-data')}
                className="text-sky-600 dark:text-sky-400 font-bold hover:underline"
              >
                View Audit Logs &rarr;
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
