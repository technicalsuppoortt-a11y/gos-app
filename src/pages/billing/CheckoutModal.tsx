import { BookingSelect as DashboardSelect } from '../booking/BookingSelect';
import { useMemo, useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { 
  CreditCard, Landmark, UploadCloud, CheckCircle2, ShieldCheck, 
  Package, Gem, FileText, Lock, X, Copy, Check, Info, AlertCircle, Settings,
  Eye, Trash2, ZoomIn, Image as ImageIcon, Plus, Minus, PackagePlus, Sliders,
  ChevronDown, ChevronUp, Sparkles, Coins, Tag, Wallet, Zap
} from 'lucide-react';
import { billing, convertMoney, DEFAULT_BILLING_SETTINGS, useBillingIdentity, useBillingSettings, useCommunicationWallet, usePlans, WALLET_CURRENCY, type AddonItem, type BillingPlan, type BillingCoupon, type BillingRequest } from '../../backend/billing';
import { usePaymentMethods, type PaymentMethod } from '../../backend/paymentMethods';
import { BankTransferDetails } from '../../components/payments/BankTransferDetails';
import {
  createPaymobCheckoutSession,
  expandPaymobCheckoutOptions,
  readPaymobPublicConfig,
  stripPaymobReturnParams,
  type PaymobPaymentOption,
  type PaymobPublicConfig,
} from '../../backend/paymobService';
import { createCheckoutSession } from '../../backend/stripeService';
import { isDemoAccount } from '../../backend/demoContext';
import { WalletTopupModal } from './WalletTopupModal';
import { Modal, Spinner, billingLabel, useAction, useCopy } from './ui';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { auth, storage } from '../../backend/firebase';
import { GatewayBrandIcon, hasGatewayBrand } from '../../components/payments/GatewayBrandIcon';

interface CheckoutModalProps {
  plan: BillingPlan;
  quantity?: number;
  mode?: 'plan' | 'renewal' | 'addon';
  initialPaymentSource?: 'wallet' | 'direct';
  onClose: () => void;
  onSuccess: (result: any) => void;
}

const brandAssets: Record<string, string> = { 
  vodafone: 'vodafone.svg', 
  instapay: 'instapay.png', 
  etisalat: 'etisalat.ico', 
  orange: 'orange.svg', 
  stc: 'stc.svg' 
};

function PaymentBrandIcon({ provider }: { provider: string }) {
  if (hasGatewayBrand(provider)) return <GatewayBrandIcon provider={provider}/>;
  if (provider === 'bank') {
    return (
      <span className="bl-brand-frame" style={{ background: 'var(--bl-surface-2)', color: 'var(--bl-accent)' }}>
        <Landmark size={18} />
      </span>
    );
  }
  if (brandAssets[provider]) {
    return (
      <span className={`bl-brand-frame ${provider}`}>
        <img className="bl-brand-logo" src={`/payment-brands/${brandAssets[provider]}`} alt={provider} />
      </span>
    );
  }
  return (
    <span className="bl-brand-frame" style={{ background: 'var(--bl-surface-2)', color: 'var(--bl-accent)' }}>
      <CreditCard size={18} />
    </span>
  );
}

export function CheckoutModal({ plan: initialPlan, quantity = 1, mode = 'plan', initialPaymentSource, onClose, onSuccess }: CheckoutModalProps) {
  const c = useCopy();
  const { busy, run } = useAction();
  const identity = useBillingIdentity();
  const { data: commWallet } = useCommunicationWallet(identity.uid);
  const [paymentSource, setPaymentSource] = useState<'wallet' | 'direct'>(() => initialPaymentSource ?? 'direct');
  const [showWalletTopup, setShowWalletTopup] = useState(false);
  const providerId = initialPlan?.ownerId || identity.providerId || 'platform';
  const paymentScope = providerId === 'platform' || identity.role === 'ADMIN' ? 'super_admin' : 'admin';
  const { methods: savedMethods, loading: methodsLoading, canManage } = usePaymentMethods({
    scope: paymentScope,
    targetId: paymentScope === 'super_admin' ? 'platform' : providerId,
  });
  const [paymobPublic, setPaymobPublic] = useState<PaymobPublicConfig | null>(null);
  useEffect(() => {
    let active = true;
    void readPaymobPublicConfig(paymentScope, paymentScope === 'super_admin' ? 'platform' : providerId).then(cfg => {
      if (active) setPaymobPublic(cfg);
    });
    return () => { active = false; };
  }, [paymentScope, providerId]);
  const { data: availablePlans } = usePlans(providerId);
  const { data: billingSettings } = useBillingSettings(providerId);
  const rate = billingSettings?.unitRate || DEFAULT_BILLING_SETTINGS.unitRate;

  // All active fixed add-on plans available from the provider
  const allFixedAddons = useMemo(() => {
    return (availablePlans || []).filter(p => p && p.kind === 'addon' && p.visible && p.id !== 'dynamic_units');
  }, [availablePlans]);

  // Selected addon plan if in standalone addon mode
  const [selectedAddonId, setSelectedAddonId] = useState<string>(() => initialPlan?.id || (allFixedAddons[0]?.id || ''));

  // Active plan (switching supported in addon mode)
  const plan = useMemo<BillingPlan>(() => {
    if (!initialPlan) {
      return allFixedAddons[0] || {
        id: 'default_addon',
        ownerId: providerId,
        audience: 'admin',
        kind: 'addon',
        name: { en: 'Add-on Pack', ar: 'باقة إضافية' },
        description: { en: 'Credit top-up', ar: 'شحن رصيد' },
        badge: { en: '', ar: '' },
        cta: { en: 'Buy', ar: 'شراء' },
        features: { en: [], ar: [] },
        price: 10,
        currency: 'USD',
        billingType: 'once',
        durationDays: null,
        credits: 100,
        tools: [],
        limits: {},
        addonType: 'credits',
        addonSeats: null,
        addonTool: null,
        visible: true,
        enabled: true,
        sortOrder: 0,
        status: 'active',
        createdAt: '',
        updatedAt: '',
        revision: 1,
      };
    }
    if (mode === 'addon' && initialPlan.id !== 'dynamic_units' && selectedAddonId && selectedAddonId !== initialPlan.id) {
      const switched = allFixedAddons.find(p => p.id === selectedAddonId);
      if (switched) return switched;
    }
    return initialPlan;
  }, [initialPlan, mode, selectedAddonId, allFixedAddons, providerId]);

  const isAddon = mode === 'addon' || plan?.kind === 'addon';
  const isDynamicStandalone = isAddon && plan?.id === 'dynamic_units';
  const safeCurrency = plan?.currency || rate?.currency || 'USD';

  // Dynamic slider units state for standalone top-up
  const initialDynamicUnits = isDynamicStandalone
    ? Math.max(rate.minUnits || 1, Math.round((plan?.credits || 100) / (rate.creditsPerUnit || 100)))
    : (rate.minUnits || 1);
  const [standaloneDynamicUnits, setStandaloneDynamicUnits] = useState<number>(initialDynamicUnits);
  const [rawStandaloneCreditsInput, setRawStandaloneCreditsInput] = useState<string | null>(() => {
    return isDynamicStandalone && plan?.credits ? plan.credits.toString() : null;
  });

  const standalonePerUnit = rate?.creditsPerUnit || 100;
  const standaloneMinUnits = rate?.minUnits || 1;
  const standaloneMaxUnits = rate?.maxUnits || 50;
  const standaloneMinCredits = standaloneMinUnits * standalonePerUnit;
  const standaloneMaxCredits = standaloneMaxUnits * standalonePerUnit;

  const standaloneCurrentInputValue = rawStandaloneCreditsInput !== null
    ? rawStandaloneCreditsInput
    : (isDynamicStandalone && plan?.credits ? plan.credits.toString() : (standaloneDynamicUnits * standalonePerUnit).toString());

  const standaloneParsedCredits = Number(standaloneCurrentInputValue);
  const standaloneHasInput = standaloneCurrentInputValue.trim() !== '';
  const standaloneIsUnderMin = standaloneHasInput && (!Number.isFinite(standaloneParsedCredits) || standaloneParsedCredits < standaloneMinCredits);
  const standaloneIsOverMax = standaloneHasInput && standaloneParsedCredits > standaloneMaxCredits;
  const standaloneIsCreditInvalid = !standaloneHasInput || standaloneIsUnderMin || standaloneIsOverMax;

  const standaloneValidationMsg = standaloneIsUnderMin
    ? c.t(`Minimum is ${standaloneMinCredits.toLocaleString('en-US')} credits (${standaloneMinUnits} ${standaloneMinUnits === 1 ? 'unit' : 'units'})`, `الحد الأدنى هو ${c.num(standaloneMinCredits)} رصيد (${c.num(standaloneMinUnits)} وحدة)`)
    : standaloneIsOverMax
    ? c.t(`Maximum is ${standaloneMaxCredits.toLocaleString('en-US')} credits (${standaloneMaxUnits} units)`, `الحد الأقصى هو ${c.num(standaloneMaxCredits)} رصيد (${c.num(standaloneMaxUnits)} وحدة)`)
    : null;

  const setStandaloneUnitsAndSync = (u: number) => {
    const clamped = Math.max(standaloneMinUnits, Math.min(standaloneMaxUnits, u));
    setStandaloneDynamicUnits(clamped);
    setRawStandaloneCreditsInput((clamped * standalonePerUnit).toString());
  };

  const [selectedMethodId, setSelectedMethodId] = useState<string>('');
  const [qty, setQty] = useState(quantity);
  const [note, setNote] = useState('');
  const [txId, setTxId] = useState('');
  const [walletPhone, setWalletPhone] = useState('');
  const [copied, setCopied] = useState(false);
  
  // Receipt file state
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string>('');
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [receiptUrl, setReceiptUrl] = useState<string>('');
  const [isZoomOpen, setIsZoomOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  
  // Completion screen
  const [completed, setCompleted] = useState<{ type: 'manual' | 'gateway'; message: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Filter ONLY active (enabled) payment methods configured in Payment Methods dashboard (/admin/payments-gateways)
  const activeMethods = useMemo<(PaymentMethod & { paymentOption?: PaymobPaymentOption })[]>(() => {
    return (savedMethods || [])
      .filter(m => m && m.enabled)
      .flatMap(m => {
        if (m.type === 'gateway' && m.provider === 'paymob') {
          return expandPaymobCheckoutOptions(m.name, paymobPublic).map(opt => ({
            ...m,
            id: opt.id,
            provider: 'paymob',
            name: opt.name,
            paymentOption: opt.paymentOption,
          }));
        }
        return [m];
      });
  }, [savedMethods, paymobPublic]);

  // Set selected payment method
  const selectedMethod = useMemo(() => {
    if (!activeMethods.length) return null;
    return activeMethods.find(m => (m.id || m.provider) === selectedMethodId) || activeMethods[0];
  }, [activeMethods, selectedMethodId]);

  // Available fixed add-ons when combining with a base plan
  const fixedAddons = useMemo(() => {
    return (availablePlans || []).filter(p => p && p.kind === 'addon' && p.visible && p.id !== plan?.id);
  }, [availablePlans, plan?.id]);

  const [selectedFixedAddons, setSelectedFixedAddons] = useState<Record<string, number>>({});
  const [includeDynamicUnits, setIncludeDynamicUnits] = useState(false);
  const [dynamicUnitsCount, setDynamicUnitsCount] = useState<number>(() => rate.minUnits || 1);
  const [isAddonsAccordionOpen, setIsAddonsAccordionOpen] = useState(false);
  const [addonAccordionTab, setAddonAccordionTab] = useState<'packages' | 'custom'>('packages');

  const [rawAccordionCreditsInput, setRawAccordionCreditsInput] = useState<string | null>(null);

  const accordionPerUnit = rate?.creditsPerUnit || 100;
  const accordionMinUnits = rate?.minUnits || 1;
  const accordionMaxUnits = rate?.maxUnits || 50;
  const accordionMinCredits = accordionMinUnits * accordionPerUnit;
  const accordionMaxCredits = accordionMaxUnits * accordionPerUnit;

  const accordionCurrentInputValue = rawAccordionCreditsInput !== null
    ? rawAccordionCreditsInput
    : (dynamicUnitsCount * accordionPerUnit).toString();

  const accordionParsedCredits = Number(accordionCurrentInputValue);
  const accordionHasInput = accordionCurrentInputValue.trim() !== '';
  const accordionIsUnderMin = accordionHasInput && (!Number.isFinite(accordionParsedCredits) || accordionParsedCredits < accordionMinCredits);
  const accordionIsOverMax = accordionHasInput && accordionParsedCredits > accordionMaxCredits;
  const accordionIsCreditInvalid = !accordionHasInput || accordionIsUnderMin || accordionIsOverMax;

  const accordionValidationMsg = accordionIsUnderMin
    ? c.t(`Minimum is ${accordionMinCredits.toLocaleString('en-US')} credits (${accordionMinUnits} ${accordionMinUnits === 1 ? 'unit' : 'units'})`, `الحد الأدنى هو ${c.num(accordionMinCredits)} رصيد (${c.num(accordionMinUnits)} وحدة)`)
    : accordionIsOverMax
    ? c.t(`Maximum is ${accordionMaxCredits.toLocaleString('en-US')} credits (${accordionMaxUnits} units)`, `الحد الأقصى هو ${c.num(accordionMaxCredits)} رصيد (${c.num(accordionMaxUnits)} وحدة)`)
    : null;

  const setAccordionUnitsAndSync = (u: number) => {
    const clamped = Math.max(accordionMinUnits, Math.min(accordionMaxUnits, u));
    setDynamicUnitsCount(clamped);
    setRawAccordionCreditsInput((clamped * accordionPerUnit).toString());
  };

  // Standalone dynamic top-up calculations
  const dynamicStandaloneCredits = !standaloneIsCreditInvalid && standaloneParsedCredits > 0
    ? standaloneParsedCredits
    : (standaloneDynamicUnits * (rate.creditsPerUnit || 100));
  const standaloneUnitsFloat = dynamicStandaloneCredits / (rate.creditsPerUnit || 100);
  const dynamicStandaloneCost = Math.round((standaloneUnitsFloat * (rate.pricePerUnit || 5)) * 100) / 100;

  // Compute itemized attached addons
  const attachedAddons = useMemo<AddonItem[]>(() => {
    if (isAddon) {
      if (isDynamicStandalone) {
        return [{
          id: 'dynamic_units',
          type: 'unit',
          qty: Number.isInteger(standaloneUnitsFloat) ? standaloneUnitsFloat : Math.round(standaloneUnitsFloat * 100) / 100,
          credits: dynamicStandaloneCredits,
          price: dynamicStandaloneCost,
          name: `${dynamicStandaloneCredits.toLocaleString('en-US')} ${c.t('Custom Credits', 'رصيد مخصص')}`,
          addonType: 'credits',
        }];
      }
      return [{
        id: plan.id,
        type: 'fixed',
        qty,
        credits: plan.credits ?? 0,
        emailCredits: plan.emailCredits ?? 0,
        price: plan.price ?? 0,
        name: c.pick(plan.name) || 'Add-on Pack',
        addonType: plan.addonType || 'credits',
        addonTool: plan.addonTool || undefined,
      }];
    }

    const items: AddonItem[] = [];
    for (const [addonId, quantity] of Object.entries(selectedFixedAddons)) {
      if (quantity > 0) {
        const found = fixedAddons.find(a => a.id === addonId);
        if (found) {
          items.push({
            id: found.id,
            type: 'fixed',
            qty: quantity,
            credits: found.credits ?? 0,
            emailCredits: found.emailCredits ?? 0,
            price: found.price ?? 0,
            name: c.pick(found.name),
            addonType: found.addonType || 'credits',
            addonTool: found.addonTool || undefined,
          });
        }
      }
    }

    if (includeDynamicUnits && dynamicUnitsCount > 0 && rate) {
      const credits = !accordionIsCreditInvalid && accordionParsedCredits > 0
        ? accordionParsedCredits
        : dynamicUnitsCount * (rate.creditsPerUnit || 100);
      const unitsFloat = credits / (rate.creditsPerUnit || 100);
      const price = Math.round((unitsFloat * (rate.pricePerUnit || 5)) * 100) / 100;
      items.push({
        id: 'dynamic_units',
        type: 'unit',
        qty: Number.isInteger(unitsFloat) ? unitsFloat : Math.round(unitsFloat * 100) / 100,
        credits,
        price,
        name: `${credits.toLocaleString('en-US')} ${c.t('Custom Credits', 'رصيد مخصص')}`,
        addonType: 'credits',
      });
    }

    return items;
  }, [isAddon, isDynamicStandalone, standaloneDynamicUnits, dynamicStandaloneCredits, dynamicStandaloneCost, plan, qty, selectedFixedAddons, fixedAddons, includeDynamicUnits, dynamicUnitsCount, rate, c]);

  const mainPlanPrice = isAddon ? 0 : Math.round((plan?.price || 0) * qty * 100) / 100;
  const addonsTotal = attachedAddons.reduce((sum, item) => sum + (item.price * (item.type === 'unit' ? 1 : item.qty)), 0);
  const totalAmount = isAddon
    ? (isDynamicStandalone ? dynamicStandaloneCost : Math.round((plan?.price || 0) * qty * 100) / 100)
    : Math.round((mainPlanPrice + addonsTotal) * 100) / 100;
  const totalCredits = isAddon
    ? (isDynamicStandalone ? dynamicStandaloneCredits : (plan?.credits || 0) * qty)
    : ((plan?.credits || 0) * qty) + attachedAddons.reduce((sum, item) => sum + (item.addonType === 'credits' ? item.credits * (item.type === 'unit' ? 1 : item.qty) : 0), 0);
  const totalEmailCredits = isAddon ? (plan.emailCredits ?? 0) * qty
    : (plan.emailCredits ?? 0) * qty + attachedAddons.reduce((sum, item) => sum + (item.emailCredits ?? 0) * item.qty, 0);

  // Coupon state
  const [couponCodeInput, setCouponCodeInput] = useState('');
  const [couponState, setCouponState] = useState<{
    status: 'idle' | 'checking' | 'valid' | 'invalid';
    coupon?: BillingCoupon;
    discount: number;
    creditBonus: number;
    error?: string;
  }>({ status: 'idle', discount: 0, creditBonus: 0 });

  const validateCouponCode = async () => {
    const raw = couponCodeInput.trim().toUpperCase();
    if (!raw) return;
    setCouponState(prev => ({ ...prev, status: 'checking', error: undefined }));
    try {
      const res = await billing<{ valid: boolean; coupon?: BillingCoupon; discount?: number; creditBonus?: number; reason?: string }>('validateCoupon', {
        code: raw,
        amount: totalAmount,
        currency: plan.currency,
        context: isAddon ? 'addon' : 'plan',
      });
      if ((res?.valid || res?.coupon) && res?.coupon) {
        setCouponState({
          status: 'valid',
          coupon: res.coupon,
          discount: res.discount ?? 0,
          creditBonus: res.creditBonus ?? (res as any).bonus ?? 0,
        });
      } else {
        setCouponState({
          status: 'invalid',
          discount: 0,
          creditBonus: 0,
          error: res?.reason || c.t('Coupon code is invalid or expired', 'كود الخصم غير صالح أو منتهي الصلاحية'),
        });
      }
    } catch (err) {
      setCouponState({
        status: 'invalid',
        discount: 0,
        creditBonus: 0,
        error: (err as Error).message || c.t('Failed to validate coupon', 'تعذر التحقق من كود الخصم'),
      });
    }
  };

  const removeCoupon = () => {
    setCouponCodeInput('');
    setCouponState({ status: 'idle', discount: 0, creditBonus: 0 });
  };

  useEffect(() => {
    if (couponState.status === 'valid' && couponState.coupon && totalAmount > 0) {
      const coupon = couponState.coupon;
      let disc = 0;
      let bonus = 0;
      if (coupon.type === 'percent') {
        disc = Math.round(((totalAmount * coupon.value) / 100) * 100) / 100;
      } else if (coupon.type === 'fixed') {
        disc = Math.min(totalAmount, coupon.value);
      } else if (coupon.type === 'credit_bonus') {
        bonus = coupon.value;
      }
      setCouponState(prev => ({ ...prev, discount: disc, creditBonus: bonus }));
    }
  }, [totalAmount]);

  const discount = couponState.status === 'valid' ? couponState.discount : 0;
  const finalAmount = Math.max(0, Math.round((totalAmount - discount) * 100) / 100);
  const creditBonus = couponState.status === 'valid' ? couponState.creditBonus : 0;
  const finalCredits = totalCredits + creditBonus;

  const walletCurrency = commWallet?.currency || WALLET_CURRENCY;
  const walletAvailable = commWallet ? Math.max(0, Math.round(((commWallet.balance ?? 0) - (commWallet.held ?? 0)) * 100) / 100) : 0;
  const walletCharge = convertMoney(finalAmount, safeCurrency, walletCurrency);
  const hasSufficientWallet = walletCharge === 0 || walletAvailable >= walletCharge;
  const walletShortfall = Math.max(0, Math.round((walletCharge - walletAvailable) * 100) / 100);

  const copyToClipboard = (text: string) => {
    if (!text) return;
    void navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  };

  const getAccountLabel = (provider: string) => {
    if (['vodafone', 'orange', 'etisalat', 'stc'].includes(provider)) {
      return c.t('Wallet Phone Number', 'رقم المحفظة الإلكترونية');
    }
    if (provider === 'instapay') {
      return c.t('InstaPay Account / Mobile', 'حساب إنستاباي أو رقم الهاتف');
    }
    if (provider === 'bank') {
      return c.t('Bank Account / IBAN', 'رقم الحساب البنكي أو الآيبان');
    }
    return c.t('Account / Wallet Reference', 'بيانات الحساب / المحفظة');
  };

  // Handle receipt selection
  const processSelectedFile = (file: File) => {
    if (!file) return;
    setReceiptFile(file);
    setReceiptUrl('');
    setUploadProgress(0);
    const isImg = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg|avif|bmp|tiff?)$/i.test(file.name);
    if (isImg) {
      const reader = new FileReader();
      reader.onload = () => setReceiptPreview(reader.result as string);
      reader.readAsDataURL(file);
    } else {
      setReceiptPreview('');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processSelectedFile(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processSelectedFile(file);
  };

  const handleRemoveReceipt = () => {
    setReceiptFile(null);
    setReceiptPreview('');
    setReceiptUrl('');
    setUploadProgress(0);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Upload receipt to Firebase Storage (with offline base64 fallback)
  const uploadReceipt = async (): Promise<string> => {
    if (!receiptFile) return receiptUrl || receiptPreview;
    try {
      setUploadProgress(10);
      const uid = auth.currentUser?.uid || 'guest';
      const ext = receiptFile.name.split('.').pop() || 'png';
      const fileName = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
      const storageRef = ref(storage, `billingReceipts/${uid}/${fileName}`);
      
      const snap = await uploadBytes(storageRef, receiptFile, { contentType: receiptFile.type || 'image/png' });
      setUploadProgress(70);
      const download = await getDownloadURL(snap.ref);
      setUploadProgress(100);
      return download;
    } catch (err) {
      console.warn('Storage upload error, using local data URL fallback:', err);
      if (receiptPreview) return receiptPreview;
      return new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => resolve(receiptPreview || '');
        reader.readAsDataURL(receiptFile);
      });
    }
  };

  // Process checkout
  const handleSubmit = async () => {
    if (paymentSource === 'wallet') {
      if (!hasSufficientWallet) return;
      await run('checkout', async () => {
        const op = isAddon ? 'requestAddon' : 'requestPlan';
        const res = await billing<{ request: BillingRequest }>(op, {
          planId: plan.id,
          quantity: isDynamicStandalone ? standaloneDynamicUnits : qty,
          mainPlanPrice,
          addons: attachedAddons,
          totalAmount: finalAmount,
          note,
          isDynamic: isDynamicStandalone,
          credits: isDynamicStandalone ? dynamicStandaloneCredits : (plan.credits ? plan.credits * qty : undefined),
          price: isDynamicStandalone ? dynamicStandaloneCost : finalAmount,
          currency: plan.currency,
          paymentMethod: 'From Wallet',
          paymentType: 'wallet',
          couponCode: couponState.status === 'valid' ? couponState.coupon?.code : undefined,
          subtotal: totalAmount,
          discount,
          creditAmount: finalCredits,
        });

        setCompleted({
          type: 'gateway',
          message: c.t(
            'Paid instantly from your Wallet! Your subscription and credits are active now, and your paid invoice is available in the Invoices tab.',
            'تم السداد فوريًا من محفظتك! تم تفعيل اشتراكك ورصيدك الآن، وأصبحت الفاتورة المدفوعة جاهزة في تبويب الفواتير.'
          ),
        });
        onSuccess(res);
      }, c.t('Activated from Wallet!', 'تم التفعيل من المحفظة!'));
      return;
    }

    if (!selectedMethod) return;

    if (selectedMethod.type === 'manual') {
      if (!receiptFile && !receiptUrl && !receiptPreview) {
        alert(c.t('Please upload your transfer receipt before confirming.', 'يرجى رفع إيصال التحويل البنكي قبل التأكيد.'));
        return;
      }
      
      await run('checkout', async () => {
        let uploaded = receiptUrl;
        if (!uploaded && receiptFile) {
          uploaded = await uploadReceipt();
          if (uploaded) setReceiptUrl(uploaded);
        }
        if (!uploaded && receiptPreview) {
          uploaded = receiptPreview;
        }

        const op = isAddon ? 'requestAddon' : 'requestPlan';
        const res = await billing<any>(op, {
          planId: plan.id,
          quantity: isDynamicStandalone ? standaloneDynamicUnits : qty,
          mainPlanPrice,
          addons: attachedAddons,
          totalAmount: finalAmount,
          note,
          isDynamic: isDynamicStandalone,
          credits: isDynamicStandalone ? dynamicStandaloneCredits : (plan.credits ? plan.credits * qty : undefined),
          price: isDynamicStandalone ? dynamicStandaloneCost : finalAmount,
          currency: plan.currency,
          paymentMethod: selectedMethod.name,
          paymentType: 'manual',
          receiptUrl: uploaded,
          receiptPath: uploaded,
          imageUrl: uploaded,
          fileUrl: uploaded,
          receiptName: receiptFile?.name || 'bank_transfer_receipt',
          fileName: receiptFile?.name || 'bank_transfer_receipt',
          transactionId: txId,
          couponCode: couponState.status === 'valid' ? couponState.coupon?.code : undefined,
          subtotal: totalAmount,
          discount,
          creditAmount: finalCredits,
        });

        // Cache receipt locally so it is immediately visible even if cloud function stripped it
        if (uploaded) {
          try {
            const receiptPayload = {
              receiptUrl: uploaded,
              receiptPath: uploaded,
              imageUrl: uploaded,
              fileUrl: uploaded,
              receiptName: receiptFile?.name || 'bank_transfer_receipt',
              fileName: receiptFile?.name || 'bank_transfer_receipt',
              transactionId: txId,
              paymentMethod: selectedMethod.name,
              timestamp: Date.now(),
            };
            const reqId = res?.request?.id || res?.id;
            if (reqId) {
              localStorage.setItem(`bl_receipt_${reqId}`, JSON.stringify(receiptPayload));
            }
            const uid = auth.currentUser?.uid || 'me';
            localStorage.setItem(`bl_pending_receipt_${uid}_${plan.id}`, JSON.stringify(receiptPayload));
            localStorage.setItem(`bl_latest_receipt_${uid}`, JSON.stringify(receiptPayload));
            localStorage.setItem('bl_latest_receipt_me', JSON.stringify(receiptPayload));
          } catch (e) {
            console.warn('LocalStorage receipt cache error:', e);
          }
        }

        setCompleted({
          type: 'manual',
          message: c.t(
            'Your transfer receipt was submitted successfully! It is now pending review. Your plan will activate once approved by the administrator.',
            'تم إرسال إيصال التحويل بنجاح! طلبك قيد المراجعة حاليًا، وسيتم تفعيل الباقة فور اعتماد الإيصال من الإدارة.'
          )
        });
        onSuccess(res);
      }, c.t('Submitting transfer request…', 'جاري إرسال طلب التحويل…'));

    } else {
      const isPaymobWallet =
        selectedMethod.provider === 'paymob' &&
        (selectedMethod.paymentOption === 'wallet' || selectedMethod.id === 'paymob_wallet');
      if (isPaymobWallet && !isDemoAccount && walletPhone.replace(/\D/g, '').length < 8) {
        alert(c.t('Please enter a valid mobile wallet phone number.', 'يرجى إدخال رقم محفظة إلكترونية صالح.'));
        return;
      }

      // Initiate the external payment gateway session FIRST without creating a premature `pending` review request.
      // Fulfillment and plan/credit activation run automatically once payment is cryptographically verified.
      await run('checkout', async () => {
        const billingOrder = {
          checkoutType: isAddon ? ('addon' as const) : ('plan' as const),
          planId: plan.id,
          quantity: isDynamicStandalone ? standaloneDynamicUnits : qty,
          mainPlanPrice,
          addons: attachedAddons,
          totalAmount: finalAmount,
          note,
          isDynamic: isDynamicStandalone,
          credits: isDynamicStandalone ? dynamicStandaloneCredits : (plan.credits ? plan.credits * qty : undefined),
          price: isDynamicStandalone ? dynamicStandaloneCost : finalAmount,
          currency: plan.currency,
          paymentMethod: selectedMethod.name,
          couponCode: couponState.status === 'valid' ? couponState.coupon?.code : undefined,
        };

        if (!isDemoAccount && finalAmount > 0 && typeof window !== 'undefined') {
          const returnBase = new URL(window.location.href);
          stripPaymobReturnParams(returnBase);
          returnBase.searchParams.delete('payment');
          returnBase.searchParams.delete('provider');
          returnBase.searchParams.delete('session_id');
          const baseHref = `${returnBase.origin}${returnBase.pathname}${returnBase.search}`;
          const sep = returnBase.search ? '&' : '?';

          if (selectedMethod.provider === 'paymob') {
            const paymobSession = await createPaymobCheckoutSession({
              scope: paymentScope,
              ownerId: paymentScope === 'super_admin' ? 'platform' : providerId,
              kind: isAddon ? 'addon' : 'plan',
              paymentOption:
                selectedMethod.paymentOption ||
                (isPaymobWallet ? 'wallet' : selectedMethod.id === 'paymob_card' ? 'card' : 'any'),
              billingOrder,
              planId: plan.id,
              planName: c.pick(plan.name) || 'Subscription Plan',
              credits: finalCredits,
              amount: finalAmount,
              currency: plan.currency,
              customerEmail: auth.currentUser?.email || '',
              customerName: auth.currentUser?.displayName || '',
              customerPhone: walletPhone.trim(),
              successUrl: `${baseHref}${sep}payment=paymob_return&provider=paymob`,
              cancelUrl: `${baseHref}${sep}payment=cancelled&provider=paymob`,
            });
            if (!paymobSession?.url) {
              throw new Error(c.t('Could not start Paymob checkout session.', 'تعذر بدء جلسة الدفع عبر Paymob.'));
            }
            window.location.assign(paymobSession.url);
            return;
          }

          if (selectedMethod.provider === 'stripe') {
            const stripeSession = await createCheckoutSession({
              scope: paymentScope,
              ownerId: paymentScope === 'super_admin' ? 'platform' : providerId,
              kind: isAddon ? 'addon' : 'plan',
              billingOrder,
              planId: plan.id,
              planName: c.pick(plan.name) || 'Subscription Plan',
              credits: finalCredits,
              amount: finalAmount,
              currency: plan.currency,
              interval: plan.billingType === 'annual' ? 'year' : plan.billingType === 'monthly' ? 'month' : 'once',
              customerEmail: auth.currentUser?.email || '',
              successUrl: `${baseHref}${sep}payment=success&provider=stripe&session_id={CHECKOUT_SESSION_ID}`,
              cancelUrl: `${baseHref}${sep}payment=cancelled&provider=stripe`,
            });
            if (!stripeSession?.url) {
              throw new Error(c.t('Could not start Stripe checkout session.', 'تعذر بدء جلسة الدفع عبر Stripe.'));
            }
            window.location.assign(stripeSession.url);
            return;
          }

          throw new Error(
            c.t(
              'Selected payment gateway is not connected yet. Choose another payment method.',
              'بوابة الدفع المختارة غير متصلة بعد. يرجى اختيار طريقة دفع أخرى.'
            )
          );
        }

        // Isolated demo workspace or zero-amount (100% discount coupon) activation
        const op = isAddon ? 'requestAddon' : 'requestPlan';
        const res = await billing<{ request: BillingRequest }>(op, {
          ...billingOrder,
          paymentType: finalAmount <= 0 ? 'wallet' : 'gateway',
          subtotal: totalAmount,
          discount,
          creditAmount: finalCredits,
        });

        setCompleted({
          type: res.request?.status === 'approved' ? 'gateway' : 'manual',
          message: res.request?.status === 'approved'
            ? c.t('Your subscription and credits are active now.', 'تم تفعيل اشتراكك وأرصدتك الآن بنجاح.')
            : c.t('Your request is pending payment review. Credits are issued after approval.', 'طلبك قيد مراجعة الدفع. يتم إصدار الرصيد بعد الموافقة.'),
        });
        onSuccess(res);
      });
    }
  };

  return (
    <Modal
      wide
      title={mode === 'renewal' ? c.t('Renew Plan', 'تجديد الباقة') : isAddon ? c.t('Purchase Add-on', 'شراء إضافة') : c.t('Secure Checkout', 'إتمام الاشتراك والدفع')}
      icon={<Lock size={18} />}
      onClose={onClose}
      footer={
        completed ? (
          <button type="button" className="bl-btn primary" onClick={onClose}>
            {c.t('Done', 'تم')}
          </button>
        ) : (
          <div className="bl-checkout-footer-actions">
            <button type="button" className="bl-btn bl-checkout-cancel-btn" onClick={onClose}>
              {c.t('Cancel', 'إلغاء')}
            </button>
            <button
              type="button"
              className="bl-btn primary bl-checkout-submit-btn"
              style={{ background: paymentSource === 'wallet' ? 'var(--bl-accent)' : undefined }}
              disabled={
                !!busy ||
                (paymentSource === 'wallet' ? !hasSufficientWallet : !selectedMethod) ||
                (isDynamicStandalone && standaloneIsCreditInvalid) ||
                (includeDynamicUnits && accordionIsCreditInvalid)
              }
              onClick={handleSubmit}
            >
              {busy ? <Spinner /> : paymentSource === 'wallet' ? <Wallet size={16} /> : <ShieldCheck size={16} />}
              <span>
                {paymentSource === 'wallet'
                  ? c.t('Pay From Wallet · Instant', 'ادفع من المحفظة · تفعيل فوري')
                  : selectedMethod?.type === 'manual'
                  ? c.t('Submit Transfer & Receipt', 'تأكيد التحويل وإرسال الإيصال')
                  : c.t('Pay Now · Instant Activation', 'ادفع الآن · تفعيل فوري')}
              </span>
            </button>
          </div>
        )
      }
    >
      {completed ? (
        <div style={{ textAlign: 'center', padding: '36px 16px', display: 'grid', gap: 16, justifyItems: 'center' }}>
          <div style={{ width: 64, height: 64, borderRadius: '50%', background: completed.type === 'gateway' ? 'var(--bl-success-soft)' : 'var(--bl-accent-soft)', color: completed.type === 'gateway' ? 'var(--bl-success)' : 'var(--bl-accent)', display: 'grid', placeItems: 'center' }}>
            <CheckCircle2 size={36} />
          </div>
          <h3 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
            {completed.type === 'gateway' ? c.t('Subscription Activated!', 'تم تفعيل الاشتراك بنجاح!') : c.t('Request Submitted for Review', 'تم إرسال الطلب للمراجعة')}
          </h3>
          <p style={{ margin: 0, color: 'var(--bl-muted)', fontSize: 14, maxWidth: 460, lineHeight: 1.6 }}>
            {completed.message}
          </p>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '8px 16px', borderRadius: 999, background: 'var(--bl-surface-2)', border: '1px solid var(--bl-border)', fontSize: 13, fontWeight: 600 }}>
            <span>{c.pick(plan.name)}</span>
            <span>·</span>
            <span style={{ color: 'var(--bl-accent-2)' }}>{c.checkoutMoney(finalAmount, plan.currency)}</span>
          </div>
        </div>
      ) : (
        <div className="bl-checkout-grid">
          {/* Hidden File Input used across modal triggers */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            style={{ display: 'none' }}
            onChange={handleFileChange}
          />
          
          {/* Left Column: Order Summary & Live Receipt Preview */}
          <div className="bl-checkout-col">
            {/* Plan / Add-on Details Card */}
            <div style={{ padding: 18, borderRadius: 14, background: 'var(--bl-surface-2)', border: '1px solid var(--bl-border)', display: 'grid', gap: 12, minWidth: 0, maxWidth: '100%', overflow: 'hidden', boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, minWidth: 0, flexWrap: 'wrap' }}>
                <div style={{ minWidth: 0, overflow: 'hidden', flex: '1 1 180px' }}>
                  <small style={{ color: 'var(--bl-muted)', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', display: 'block' }}>
                    {isAddon ? (isDynamicStandalone ? c.t('Custom Credit Top-up', 'شحن رصيد مخصص') : c.t('Selected Add-on', 'الإضافة المختارة')) : c.t('Selected Plan', 'الباقة المختارة')}
                  </small>
                  <h3 style={{ margin: '4px 0 0', fontSize: 16.5, fontWeight: 800, display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0, lineHeight: 1.3 }}>
                    <span style={{ flexShrink: 0, marginTop: 2, display: 'inline-flex' }}>
                      {isAddon ? <Package size={17} color="var(--bl-accent)" /> : <Gem size={17} color="var(--bl-accent)" />}
                    </span>
                    <span style={{ minWidth: 0, overflowWrap: 'anywhere', wordBreak: 'break-word', fontVariantNumeric: 'tabular-nums' }}>
                      {isDynamicStandalone ? `${dynamicStandaloneCredits.toLocaleString('en-US')} ${c.t('Custom Credits Top-up', 'شحن رصيد مخصص')}` : c.pick(plan.name)}
                    </span>
                  </h3>
                </div>
                <span className="bl-pill violet plain" style={{ flexShrink: 0 }}>{billingLabel(plan, c)}</span>
              </div>

              {/* Standalone Add-on Controls */}
              {isAddon && (
                <div style={{ display: 'grid', gap: 10, minWidth: 0 }}>
                  {isDynamicStandalone ? (
                    <div style={{ display: 'grid', gap: 10, padding: 12, borderRadius: 10, background: 'var(--bl-surface)', border: '1px solid var(--bl-border)', minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, fontSize: 12.5, minWidth: 0 }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, flex: '1 1 auto' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', minWidth: 0 }}>
                            <span style={{ fontWeight: 600 }}>{c.t('Enter Credits', 'أدخل كمية الرصيد')}:</span>
                            <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', minWidth: 0, maxWidth: '100%' }}>
                              <input
                                type="text"
                                inputMode="numeric"
                                value={standaloneCurrentInputValue}
                                onChange={e => {
                                  const text = e.target.value;
                                  const clean = text.replace(/[^\d]/g, '');
                                  setRawStandaloneCreditsInput(clean);
                                  const n = Number(clean);
                                  if (clean !== '' && Number.isFinite(n) && n >= standaloneMinCredits && n <= standaloneMaxCredits) {
                                    const u = Math.round(n / standalonePerUnit);
                                    setStandaloneDynamicUnits(u);
                                  }
                                }}
                                onBlur={() => {
                                  if (standaloneCurrentInputValue.trim() === '') {
                                    setRawStandaloneCreditsInput((standaloneDynamicUnits * standalonePerUnit).toString());
                                  }
                                }}
                                placeholder={`${standaloneMinCredits} - ${standaloneMaxCredits}`}
                                style={{
                                  width: 138,
                                  maxWidth: '100%',
                                  height: 32,
                                  padding: '0 8px',
                                  paddingInlineEnd: 50,
                                  borderRadius: 6,
                                  border: standaloneValidationMsg ? '1.5px solid #ef4444' : '1.5px solid var(--bl-accent)',
                                  background: 'var(--bl-surface-2)',
                                  color: standaloneValidationMsg ? '#ef4444' : 'var(--bl-text)',
                                  fontSize: 13,
                                  fontWeight: 700,
                                  fontVariantNumeric: 'tabular-nums',
                                  outline: 'none',
                                  transition: 'border-color 0.2s',
                                }}
                              />
                              <span style={{ position: 'absolute', insetInlineEnd: 6, fontSize: 11, color: standaloneValidationMsg ? '#ef4444' : 'var(--bl-muted)', fontWeight: 600, pointerEvents: 'none' }}>
                                {c.t('credits', 'رصيد')}
                              </span>
                            </div>
                          </div>
                          {standaloneValidationMsg && (
                            <div style={{ color: '#ef4444', fontSize: 11.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 8px', borderRadius: 6, background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)', minWidth: 0, overflowWrap: 'anywhere' }}>
                              <AlertCircle size={13} style={{ flexShrink: 0 }} />
                              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{standaloneValidationMsg}</span>
                            </div>
                          )}
                        </div>
                        <span style={{ color: 'var(--bl-accent)', fontWeight: 700, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere' }}>
                          {Number.isInteger(standaloneUnitsFloat) ? standaloneUnitsFloat.toLocaleString('en-US') : standaloneUnitsFloat.toFixed(1)} {c.t(standaloneUnitsFloat === 1 ? 'unit' : 'units', 'وحدة')}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={standaloneMinUnits}
                        max={standaloneMaxUnits}
                        value={standaloneDynamicUnits}
                        onChange={e => setStandaloneUnitsAndSync(Number(e.target.value))}
                        style={{ width: '100%', accentColor: 'var(--bl-accent)', cursor: 'pointer' }}
                      />
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {[1, 5, 10, 25].filter(u => u >= standaloneMinUnits && u <= standaloneMaxUnits).map(u => (
                          <button
                            key={u}
                            type="button"
                            onClick={() => setStandaloneUnitsAndSync(u)}
                            className="bl-btn"
                            style={{
                              padding: '4px 10px',
                              fontSize: 11.5,
                              fontWeight: 600,
                              borderRadius: 8,
                              borderColor: standaloneDynamicUnits === u ? 'var(--bl-accent)' : undefined,
                              background: standaloneDynamicUnits === u ? 'rgba(124, 58, 237, 0.12)' : undefined,
                              color: standaloneDynamicUnits === u ? 'var(--bl-accent)' : undefined,
                            }}
                          >
                            +{c.num(u * standalonePerUnit)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      {allFixedAddons.length > 1 && (
                        <div style={{ display: 'grid', gap: 5 }}>
                          <label style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--bl-muted)' }}>
                            {c.t('Change Package', 'تغيير الباقة')}
                          </label>
                          <DashboardSelect
                            value={selectedAddonId || plan.id}
                            onChange={e => setSelectedAddonId(e.target.value)}
                            style={{
                              padding: '8px 12px',
                              borderRadius: 10,
                              border: '1px solid var(--bl-border)',
                              background: 'var(--bl-surface)',
                              color: 'inherit',
                              fontSize: 13,
                              fontWeight: 600,
                              cursor: 'pointer',
                              outline: 'none',
                            }}
                          >
                            {allFixedAddons.map(a => (
                              <option key={a.id} value={a.id}>
                                {c.pick(a.name)} — {c.money(a.price, a.currency)} (+{c.num(a.credits || 0)} {c.t('credits', 'رصيد')})
                              </option>
                            ))}
                          </DashboardSelect>
                        </div>
                      )}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', borderRadius: 10, background: 'var(--bl-surface)', border: '1px solid var(--bl-border)' }}>
                        <span style={{ fontSize: 13, fontWeight: 600 }}>{c.t('Quantity', 'الكمية')}</span>
                        <div className="bl-qty">
                          <button type="button" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
                          <span>{qty}</span>
                          <button type="button" onClick={() => setQty(qty + 1)}>+</button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Order Cost Breakdown */}
              <div style={{ borderBlockStart: '1px solid var(--bl-border)', paddingBlockStart: 12, display: 'grid', gap: 8, fontSize: 13, minWidth: 0 }}>
                {!isAddon && (
                  <div className="bl-checkout-breakdown-row" style={{ color: 'var(--bl-muted)' }}>
                    <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{c.t('Main Plan', 'الباقة الأساسية')} ({c.pick(plan.name)})</span>
                    <b className="bl-checkout-breakdown-val">{c.money(mainPlanPrice, plan.currency)}</b>
                  </div>
                )}
                {isAddon && (
                  <div className="bl-checkout-breakdown-row" style={{ color: 'var(--bl-muted)' }}>
                    <span>{isDynamicStandalone ? c.t('Rate per unit', 'السعر لكل وحدة') : c.t('Price per pack', 'السعر لكل باقة')}</span>
                    <b className="bl-checkout-breakdown-val">{isDynamicStandalone ? c.money(rate.pricePerUnit, rate.currency || plan.currency) : c.money(plan.price, plan.currency)}</b>
                  </div>
                )}
                {!isAddon && attachedAddons.map(a => (
                  <div key={a.id} className="bl-checkout-breakdown-row" style={{ color: 'var(--bl-accent)', fontSize: 12.5, fontWeight: 600 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0, overflowWrap: 'anywhere' }}>
                      <Package size={13} style={{ flexShrink: 0 }} />
                      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{typeof a.name === 'string' ? a.name : c.pick(a.name)} {a.qty > 1 ? `×${a.qty}` : ''}</span>
                    </span>
                    <span className="bl-checkout-breakdown-val">+{c.money(a.price * (a.type === 'unit' ? 1 : a.qty), plan.currency)}</span>
                  </div>
                ))}
                <div className="bl-checkout-breakdown-row" style={{ color: 'var(--bl-muted)' }}>
                  <span>{c.t('AI credits', 'رصيد الذكاء الاصطناعي')}</span>
                  <b className="bl-checkout-breakdown-val">{c.num(finalCredits)}{creditBonus > 0 ? ` (+${c.num(creditBonus)} bonus)` : ''}</b>
                </div>
                <div className="bl-checkout-breakdown-row" style={{ color: 'var(--bl-muted)' }}>
                  <span>{c.t('Email credits', 'رصيد البريد الإلكتروني')}</span>
                  <b className="bl-checkout-breakdown-val">{c.num(totalEmailCredits)}</b>
                </div>
                {discount > 0 && (
                  <div className="bl-checkout-breakdown-row" style={{ color: 'var(--bl-success)', fontWeight: 600 }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <Tag size={13} style={{ flexShrink: 0 }} />
                      {c.t('Coupon discount', 'خصم الكوبون')}
                    </span>
                    <span className="bl-checkout-breakdown-val">-{c.money(discount, plan.currency)}</span>
                  </div>
                )}
                <div className="bl-checkout-total-row">
                  <span>{c.t('Total due', 'المبلغ الإجمالي')}</span>
                  <span className="bl-checkout-total-val">{c.checkoutMoney(finalAmount, plan.currency)}</span>
                </div>
              </div>
            </div>

            {/* Optional Attached Add-ons & Top-ups Section */}
            {!isAddon && (rate || fixedAddons.length > 0) && (
              <div className="bl-addon-accordion">
                <button
                  type="button"
                  onClick={() => setIsAddonsAccordionOpen(open => !open)}
                  className="bl-addon-accordion-head"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ display: 'grid', placeItems: 'center', width: 30, height: 30, borderRadius: 8, background: 'rgba(124, 58, 237, 0.12)', color: 'var(--bl-accent)' }}>
                      <PackagePlus size={16} />
                    </span>
                    <div>
                      <b style={{ fontSize: 13, display: 'block', color: 'var(--bl-text)' }}>{c.t('Combine Add-ons & Top-ups (Optional)', 'إضافة باقات أو شحن رصيد إضافي (اختياري)')}</b>
                      <small style={{ color: 'var(--bl-muted)', fontSize: 11.5 }}>
                        {attachedAddons.length > 0
                          ? c.t(`${attachedAddons.length} item(s) attached (+${c.money(addonsTotal, plan.currency)})`, `تمت إضافة ${attachedAddons.length} عناصر (+${c.money(addonsTotal, plan.currency)})`)
                          : c.t('Attach fixed packages or custom credits to checkout', 'أضف باقات ثابتة أو رصيدًا مخصصًا عند الدفع')}
                      </small>
                    </div>
                  </div>
                  <span style={{ color: 'var(--bl-muted)', display: 'grid', placeItems: 'center' }}>
                    {isAddonsAccordionOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </span>
                </button>

                {isAddonsAccordionOpen && (
                  <div style={{ padding: '0 14px 14px', borderBlockStart: '1px solid var(--bl-border)', display: 'grid', gap: 12 }}>
                    {/* Segmented Switcher if both modes are available */}
                    {fixedAddons.length > 0 && rate && (
                      <div style={{ display: 'flex', gap: 4, background: 'var(--bl-surface)', padding: 4, borderRadius: 10, border: '1px solid var(--bl-border)' }}>
                        <button
                          type="button"
                          className={`bl-addon-seg-btn${addonAccordionTab === 'packages' ? ' active' : ''}`}
                          onClick={() => setAddonAccordionTab('packages')}
                        >
                          <Package size={13} />
                          {c.t(`Fixed Packages (${fixedAddons.length})`, `باقات ثابتة (${fixedAddons.length})`)}
                        </button>
                        <button
                          type="button"
                          className={`bl-addon-seg-btn${addonAccordionTab === 'custom' ? ' active' : ''}`}
                          onClick={() => setAddonAccordionTab('custom')}
                        >
                          <Coins size={13} />
                          {c.t('Custom Credits', 'رصيد مخصص')}
                        </button>
                      </div>
                    )}

                    {/* Fixed Packages Tab */}
                    {(addonAccordionTab === 'packages' || !rate) && fixedAddons.length > 0 && (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {fixedAddons.map(a => {
                          const quantity = selectedFixedAddons[a.id] || 0;
                          return (
                            <div key={a.id} className="bl-addon-item-card">
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                                <div style={{ width: 28, height: 28, borderRadius: 8, background: 'rgba(124, 58, 237, 0.08)', color: 'var(--bl-accent)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                                  <Package size={14} />
                                </div>
                                <div style={{ minWidth: 0 }}>
                                  <b style={{ fontSize: 12.5, display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.pick(a.name)}</b>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--bl-muted)', flexWrap: 'wrap' }}>
                                    <span style={{ color: 'var(--bl-accent)', fontWeight: 600 }}>{c.money(a.price, a.currency)}</span>
                                    <span>·</span>
                                    <span>
                                      {a.addonType === 'seats'
                                        ? c.t(`+${a.addonSeats} seats`, `+${c.num(a.addonSeats ?? 0)} مقاعد`)
                                        : c.t(`+${(a.credits || 0).toLocaleString('en-US')} credits`, `+${c.num(a.credits || 0)} رصيد`)}
                                    </span>
                                  </div>
                                </div>
                              </div>
                              <div className="bl-qty">
                                <button type="button" onClick={() => setSelectedFixedAddons(prev => ({ ...prev, [a.id]: Math.max(0, quantity - 1) }))}>−</button>
                                <span>{quantity}</span>
                                <button type="button" onClick={() => setSelectedFixedAddons(prev => ({ ...prev, [a.id]: quantity + 1 }))}>+</button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Custom Credits Slider Tab */}
                    {(addonAccordionTab === 'custom' || fixedAddons.length === 0) && rate && (
                      <div style={{ padding: 12, borderRadius: 10, background: 'var(--bl-surface)', border: '1px solid var(--bl-border)', display: 'grid', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', margin: 0 }}>
                            <input
                              type="checkbox"
                              checked={includeDynamicUnits}
                              onChange={e => setIncludeDynamicUnits(e.target.checked)}
                              style={{ width: 16, height: 16, accentColor: 'var(--bl-accent)' }}
                            />
                            <span style={{ fontSize: 13, fontWeight: 700 }}>
                              <Coins size={13} style={{ display: 'inline', marginInlineEnd: 4, color: 'var(--bl-accent)' }} />
                              {c.t('Enable Custom Credit Top-up', 'تفعيل شحن رصيد مخصص')}
                            </span>
                          </label>
                          <small style={{ color: 'var(--bl-accent)', fontWeight: 700 }}>
                            {c.money(rate.pricePerUnit, rate.currency || plan.currency)} / {c.num(rate.creditsPerUnit)} {c.t('credits', 'رصيد')}
                          </small>
                        </div>

                        {includeDynamicUnits && (
                          <div style={{ display: 'grid', gap: 8, paddingBlockStart: 4 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, fontSize: 12.5 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontWeight: 600 }}>{c.t('Enter Credits', 'أدخل كمية الرصيد')}:</span>
                                <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    value={accordionCurrentInputValue}
                                    onChange={e => {
                                      const text = e.target.value;
                                      const clean = text.replace(/[^\d]/g, '');
                                      setRawAccordionCreditsInput(clean);
                                      const n = Number(clean);
                                      if (clean !== '' && Number.isFinite(n) && n >= accordionMinCredits && n <= accordionMaxCredits) {
                                        const u = Math.round(n / accordionPerUnit);
                                        setDynamicUnitsCount(u);
                                      }
                                    }}
                                    onBlur={() => {
                                      if (accordionCurrentInputValue.trim() === '') {
                                        setRawAccordionCreditsInput((dynamicUnitsCount * accordionPerUnit).toString());
                                      }
                                    }}
                                    placeholder={`${accordionMinCredits} - ${accordionMaxCredits}`}
                                    style={{
                                      width: 120,
                                      height: 30,
                                      padding: '0 8px',
                                      paddingInlineEnd: 48,
                                      borderRadius: 6,
                                      border: accordionValidationMsg ? '1.5px solid #ef4444' : '1.5px solid var(--bl-accent)',
                                      background: 'var(--bl-surface-2)',
                                      color: accordionValidationMsg ? '#ef4444' : 'var(--bl-text)',
                                      fontSize: 12.5,
                                      fontWeight: 700,
                                      outline: 'none',
                                      transition: 'border-color 0.2s',
                                    }}
                                  />
                                  <span style={{ position: 'absolute', insetInlineEnd: 6, fontSize: 11, color: accordionValidationMsg ? '#ef4444' : 'var(--bl-muted)', fontWeight: 600, pointerEvents: 'none' }}>
                                    {c.t('credits', 'رصيد')}
                                  </span>
                                </div>
                              </div>
                              <span style={{ color: 'var(--bl-accent)', fontWeight: 700 }}>
                                +{c.num(dynamicUnitsCount * accordionPerUnit)} {c.t('credits', 'رصيد')} (+{c.money(Math.round(dynamicUnitsCount * (rate.pricePerUnit || 5) * 100) / 100, rate.currency || plan.currency)})
                              </span>
                            </div>

                            {accordionValidationMsg && (
                              <div style={{ color: '#ef4444', fontSize: 11.5, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 8px', borderRadius: 6, background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)' }}>
                                <AlertCircle size={13} style={{ flexShrink: 0 }} />
                                <span>{accordionValidationMsg}</span>
                              </div>
                            )}

                            <input
                              type="range"
                              min={accordionMinUnits}
                              max={accordionMaxUnits}
                              value={dynamicUnitsCount}
                              onChange={e => setAccordionUnitsAndSync(Number(e.target.value))}
                              style={{ width: '100%', accentColor: 'var(--bl-accent)', cursor: 'pointer' }}
                            />
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                              {[1, 5, 10, 25].filter(u => u >= accordionMinUnits && u <= accordionMaxUnits).map(u => (
                                <button
                                  key={u}
                                  type="button"
                                  onClick={() => setAccordionUnitsAndSync(u)}
                                  className="bl-btn"
                                  style={{
                                    padding: '3px 8px',
                                    fontSize: 11,
                                    fontWeight: 600,
                                    borderRadius: 6,
                                    borderColor: dynamicUnitsCount === u ? 'var(--bl-accent)' : undefined,
                                    background: dynamicUnitsCount === u ? 'rgba(124, 58, 237, 0.12)' : undefined,
                                    color: dynamicUnitsCount === u ? 'var(--bl-accent)' : undefined,
                                  }}
                                >
                                  {u} {c.t(u === 1 ? 'unit' : 'units', 'وحدة')}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Coupon / Promo Code Input Card */}
            <div style={{ padding: 14, borderRadius: 12, background: 'var(--bl-surface-2)', border: '1px solid var(--bl-border)', display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
                  <Tag size={14} color="var(--bl-accent)" />
                  {c.t('Coupon or Promo Code', 'كود الخصم أو الترويج')}
                </label>
                {couponState.status === 'valid' && (
                  <button
                    type="button"
                    onClick={removeCoupon}
                    style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: 11, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}
                  >
                    <X size={12} />
                    {c.t('Remove', 'إزالة')}
                  </button>
                )}
              </div>

              {couponState.status === 'valid' && couponState.coupon ? (
                <div style={{ padding: '8px 12px', borderRadius: 8, background: 'var(--bl-success-soft)', border: '1px solid var(--bl-success)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <CheckCircle2 size={16} color="var(--bl-success)" />
                    <div>
                      <b style={{ fontSize: 12, fontFamily: 'monospace', color: 'var(--bl-success)' }}>{couponState.coupon.code}</b>
                      <div style={{ fontSize: 11, color: 'var(--bl-muted)' }}>
                        {couponState.coupon.type === 'percent'
                          ? c.t(`${couponState.coupon.value}% discount applied`, `تم تطبيق خصم ${couponState.coupon.value}%`)
                          : couponState.coupon.type === 'fixed'
                          ? c.t(`${c.money(couponState.coupon.value, plan.currency)} discount applied`, `تم تطبيق خصم ${c.money(couponState.coupon.value, plan.currency)}`)
                          : c.t(`+${couponState.coupon.value} bonus credits!`, `+${couponState.coupon.value} رصيد إضافي هدية!`)}
                      </div>
                    </div>
                  </div>
                  <strong style={{ fontSize: 12, color: 'var(--bl-success)' }}>
                    {discount > 0 ? `-${c.money(discount, plan.currency)}` : `+${couponState.creditBonus} credits`}
                  </strong>
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 6 }}>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="text"
                      className="bl-input"
                      placeholder={c.t('Enter coupon code…', 'أدخل كود الخصم…')}
                      value={couponCodeInput}
                      onChange={e => setCouponCodeInput(e.target.value.toUpperCase())}
                      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void validateCouponCode(); } }}
                      style={{ fontSize: 12.5, textTransform: 'uppercase', fontFamily: 'monospace' }}
                    />
                    <button
                      type="button"
                      className="bl-btn sm"
                      disabled={!couponCodeInput.trim() || couponState.status === 'checking'}
                      onClick={() => void validateCouponCode()}
                    >
                      {couponState.status === 'checking' ? <Spinner size={13} /> : c.t('Apply', 'تطبيق')}
                    </button>
                  </div>
                  {couponState.status === 'invalid' && couponState.error && (
                    <span style={{ fontSize: 11, color: '#ef4444', display: 'flex', alignItems: 'center', gap: 4 }}>
                      <AlertCircle size={12} />
                      {couponState.error}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Dedicated Live Receipt Preview Section (When Manual Transfer is selected) */}
            {paymentSource === 'direct' && selectedMethod?.type === 'manual' && (
              <div style={{ display: 'grid', gap: 8, minWidth: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minWidth: 0 }}>
                  <label style={{ fontSize: 12.5, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
                    <ImageIcon size={14} color="var(--bl-accent)" />
                    {c.t('Live Receipt Preview', 'معاينة إيصال التحويل')}
                  </label>
                  <span className={`bl-pill ${receiptFile ? 'green' : 'amber'} plain`} style={{ fontSize: 11, flexShrink: 0 }}>
                    {receiptFile ? c.t('Ready', 'جاهز') : c.t('Required', 'إلزامي')}
                  </span>
                </div>

                {!receiptFile ? (
                  /* Before Upload: Interactive Dropzone Placeholder */
                  <div
                    className={`bl-receipt-dropzone${isDragging ? ' dragging' : ''}`}
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click(); }}
                  >
                    <div className="bl-receipt-drop-icon">
                      <UploadCloud size={22} />
                    </div>
                    <div className="bl-receipt-drop-title">
                      {c.t('Click or drag & drop receipt here', 'اضغط أو اسحب وأفلت الإيصال هنا')}
                    </div>
                    <div className="bl-receipt-drop-hint">
                      {c.t('Clear screenshot showing amount & reference number', 'صورة واضحة توضح المبلغ ورقم الحوالة')}
                    </div>
                    <span className="bl-receipt-drop-badge">
                      PNG · JPG · PDF ({c.t('Max 15MB', 'بحد أقصى 15 ميجابايت')})
                    </span>
                  </div>
                ) : (
                  /* After Upload: High Quality Receipt Image Preview Card */
                  <div className="bl-receipt-preview-card">
                    {receiptPreview ? (
                      <div
                        className="bl-receipt-img-frame"
                        onClick={() => setIsZoomOpen(true)}
                        title={c.t('Click to expand full size', 'انقر للتكبير بالحجم الكامل')}
                      >
                        <img src={receiptPreview} alt="Receipt preview" className="bl-receipt-img" />
                        <div className="bl-receipt-zoom-badge">
                          <ZoomIn size={13} />
                          <span>{c.t('Click to zoom', 'تكبير')}</span>
                        </div>
                      </div>
                    ) : (
                      <div className="bl-receipt-doc-frame">
                        <FileText size={40} color="var(--bl-accent)" />
                        <b style={{ fontSize: 13, color: 'var(--bl-text)' }}>{c.t('PDF Receipt Document', 'مستند إيصال PDF')}</b>
                        <small style={{ color: 'var(--bl-muted)', fontSize: 11 }}>
                          {c.t('Document ready for administrator verification', 'المستند جاهز للمراجعة والاعتماد')}
                        </small>
                      </div>
                    )}

                    {/* Upload Progress Bar if in progress */}
                    {uploadProgress > 0 && uploadProgress < 100 && (
                      <div className="bl-meter" style={{ height: 4, borderRadius: 0 }}>
                        <b style={{ width: `${uploadProgress}%` }} />
                      </div>
                    )}

                    {/* Metadata Bar & Actions with STRICT text truncation */}
                    <div className="bl-receipt-meta-bar">
                      <div className="bl-receipt-meta-info">
                        <span className="bl-receipt-file-name" title={receiptFile.name}>
                          {receiptFile.name}
                        </span>
                        <span className="bl-receipt-file-size">
                          {(receiptFile.size / 1024).toFixed(1)} KB
                        </span>
                      </div>
                      <div className="bl-receipt-actions">
                        {receiptPreview && (
                          <button
                            type="button"
                            className="bl-receipt-action-btn"
                            title={c.t('View full size', 'عرض بالحجم الكامل')}
                            onClick={() => setIsZoomOpen(true)}
                          >
                            <Eye size={12} />
                            <span>{c.t('View', 'عرض')}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          className="bl-receipt-action-btn"
                          title={c.t('Choose a different file', 'اختيار ملف آخر')}
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <UploadCloud size={12} />
                          <span>{c.t('Change', 'تغيير')}</span>
                        </button>
                        <button
                          type="button"
                          className="bl-receipt-action-btn danger"
                          title={c.t('Remove receipt', 'حذف الإيصال')}
                          onClick={handleRemoveReceipt}
                        >
                          <Trash2 size={12} />
                          <span>{c.t('Remove', 'حذف')}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Note Input */}
            <label className="bl-field" style={{ margin: 0, minWidth: 0 }}>
              <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--bl-muted)' }}>
                {c.t('Order Note (Optional)', 'ملاحظات إضافية (اختياري)')}
              </span>
              <input
                type="text"
                className="bl-input"
                style={{ fontSize: 13, width: '100%', boxSizing: 'border-box' }}
                placeholder={c.t('e.g. Please expedite activation', 'مثال: نرجو سرعة التفعيل')}
                value={note}
                onChange={e => setNote(e.target.value)}
              />
            </label>

            {/* Security Guarantee */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--bl-muted)' }}>
              <ShieldCheck size={15} color="var(--bl-success)" style={{ flexShrink: 0 }} />
              <span>{c.t('256-bit encrypted secure transaction.', 'عملية دفع آمنة ومشفرة بالكامل.')}</span>
            </div>
          </div>

          {/* Right Column: Dual Payment Gateway (From Wallet vs Pay Now) */}
          <div className="bl-checkout-col">
            {/* Dual Payment Source Selector */}
            <div style={{ display: 'grid', gap: 8, minWidth: 0, maxWidth: '100%' }}>
              <label style={{ fontSize: 13, fontWeight: 700, display: 'block', margin: 0 }}>
                {c.t('Select Payment Option', 'اختر خيار الدفع')}
              </label>
              <div className="bl-checkout-pay-sources">
                <button
                  type="button"
                  className="bl-checkout-pay-source-btn"
                  onClick={() => setPaymentSource('wallet')}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 4,
                    padding: '12px 13px',
                    borderRadius: 12,
                    border: paymentSource === 'wallet' ? '2px solid var(--bl-accent)' : '1px solid var(--bl-border)',
                    background: paymentSource === 'wallet' ? 'var(--bl-accent-soft)' : 'var(--bl-surface)',
                    color: 'var(--bl-text)',
                    cursor: 'pointer',
                    textAlign: 'start',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 800, color: paymentSource === 'wallet' ? 'var(--bl-accent-2)' : 'var(--bl-text)', minWidth: 0 }}>
                      <Wallet size={15} style={{ flexShrink: 0 }} />
                      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{c.t('From Wallet', 'من المحفظة')}</span>
                    </span>
                    <span className="bl-pill green plain" style={{ fontSize: 10, padding: '2px 7px', flexShrink: 0 }}>
                      {c.t('Instant', 'فوري')}
                    </span>
                  </div>
                  <small style={{ fontSize: 11.5, color: 'var(--bl-muted)', fontWeight: 600, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere', wordBreak: 'break-word', maxWidth: '100%' }}>
                    {c.t('Available:', 'المتاح:')} {c.money(walletAvailable, walletCurrency)}
                  </small>
                </button>

                <button
                  type="button"
                  className="bl-checkout-pay-source-btn"
                  onClick={() => setPaymentSource('direct')}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-start',
                    gap: 4,
                    padding: '12px 13px',
                    borderRadius: 12,
                    border: paymentSource === 'direct' ? '2px solid var(--bl-accent)' : '1px solid var(--bl-border)',
                    background: paymentSource === 'direct' ? 'var(--bl-accent-soft)' : 'var(--bl-surface)',
                    color: 'var(--bl-text)',
                    cursor: 'pointer',
                    textAlign: 'start',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 6, minWidth: 0, flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 800, color: paymentSource === 'direct' ? 'var(--bl-accent)' : 'var(--bl-text)', minWidth: 0 }}>
                      <CreditCard size={15} style={{ flexShrink: 0 }} />
                      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{c.t('Pay Now', 'ادفع الآن')}</span>
                    </span>
                    <span className="bl-pill violet plain" style={{ fontSize: 10, padding: '2px 7px', flexShrink: 0 }}>
                      {c.t('Direct', 'مباشر')}
                    </span>
                  </div>
                  <small style={{ fontSize: 11.5, color: 'var(--bl-muted)', fontWeight: 600, overflowWrap: 'anywhere', wordBreak: 'break-word', maxWidth: '100%' }}>
                    {c.t('Gateway / Upload Receipt', 'بوابة دفع / رفع إيصال')}
                  </small>
                </button>
              </div>
            </div>

            {paymentSource === 'wallet' ? (
              <div style={{ padding: 16, borderRadius: 14, background: 'var(--bl-surface-2)', border: '1px solid var(--bl-border)', display: 'grid', gap: 12, minWidth: 0, maxWidth: '100%', boxSizing: 'border-box' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <span style={{ width: 34, height: 34, borderRadius: 10, background: 'var(--bl-accent-soft)', color: 'var(--bl-accent-2)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                      <Zap size={17} />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <b style={{ fontSize: 13.5, display: 'block', overflowWrap: 'anywhere' }}>{c.t('Instant Wallet Deduction', 'خصم فوري من المحفظة')}</b>
                      <small style={{ fontSize: 11.5, color: 'var(--bl-muted)', overflowWrap: 'anywhere' }}>
                        {identity.role === 'ADMIN'
                          ? c.t('Settles directly with Super Admin · Instant activation', 'تسوية فورية مع الإدارة العليا · تفعيل مباشر')
                          : c.t('Settles directly with your Admin provider · Instant activation', 'تسوية فورية مع مزود الخدمة · تفعيل مباشر')}
                      </small>
                    </div>
                  </div>
                </div>

                <div style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 10, background: 'var(--bl-surface)', border: '1px solid var(--bl-border)', fontSize: 13, minWidth: 0 }}>
                  <div className="bl-checkout-breakdown-row" style={{ color: 'var(--bl-muted)' }}>
                    <span>{c.t('Available Wallet Balance', 'رصيد المحفظة المتاح')}</span>
                    <b className="bl-checkout-breakdown-val" style={{ color: 'var(--bl-text)', fontFamily: 'monospace' }}>{c.money(walletAvailable, walletCurrency)}</b>
                  </div>
                  <div className="bl-checkout-breakdown-row" style={{ color: 'var(--bl-muted)' }}>
                    <span>{c.t('Order Deduction', 'قيمة الخصم للطلب')}</span>
                    <b className="bl-checkout-breakdown-val" style={{ color: 'var(--bl-accent-2)', fontFamily: 'monospace' }}>-{c.money(walletCharge, walletCurrency)}</b>
                  </div>
                  <div className="bl-checkout-breakdown-row" style={{ paddingTop: 8, borderTop: '1px dashed var(--bl-border)', fontWeight: 700 }}>
                    <span>{c.t('Remaining Wallet Balance', 'الرصيد المتبقي بعد الشراء')}</span>
                    <span className="bl-checkout-breakdown-val" style={{ color: hasSufficientWallet ? 'var(--bl-text)' : '#ef4444', fontFamily: 'monospace' }}>
                      {hasSufficientWallet ? c.money(Math.max(0, walletAvailable - walletCharge), walletCurrency) : c.t('Insufficient', 'غير كافٍ')}
                    </span>
                  </div>
                </div>

                {!hasSufficientWallet ? (
                  <div style={{ padding: 12, borderRadius: 10, background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)', display: 'grid', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 12.5, color: 'var(--bl-text)' }}>
                      <AlertCircle size={16} color="#d97706" style={{ flexShrink: 0, marginTop: 1 }} />
                      <div>
                        <b style={{ display: 'block', marginBottom: 2 }}>
                          {c.t('Insufficient Wallet Funds', 'رصيد المحفظة غير كافٍ')}
                        </b>
                        <span style={{ color: 'var(--bl-muted)' }}>
                          {c.t(
                            `You need an additional ${c.money(walletShortfall, walletCurrency)} in your wallet, or switch to "Pay Now" to upload a direct payment receipt.`,
                            `تحتاج إلى ${c.money(walletShortfall, walletCurrency)} إضافية في المحفظة، أو اختر "ادفع الآن" لرفع إيصال دفع مباشر.`
                          )}
                        </span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="bl-btn primary sm"
                        style={{ background: 'var(--bl-accent)' }}
                        onClick={() => setShowWalletTopup(true)}
                      >
                        <Plus size={14} />
                        {c.t('Top Up Wallet', 'شحن المحفظة')}
                      </button>
                      <button
                        type="button"
                        className="bl-btn sm"
                        onClick={() => setPaymentSource('direct')}
                      >
                        <CreditCard size={14} />
                        {c.t('Switch to Pay Now', 'التحويل إلى ادفع الآن')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 10, background: 'var(--bl-accent-soft)', border: '1px solid var(--bl-border-strong)', fontSize: 12, color: 'var(--bl-accent-2)', fontWeight: 600 }}>
                    <CheckCircle2 size={15} style={{ flexShrink: 0 }} />
                    <span>
                      {c.t(
                        'Sufficient wallet balance confirmed. Click "Pay From Wallet" below to activate immediately.',
                        'رصيد المحفظة كافٍ. اضغط "ادفع من المحفظة" بالأسفل للتفعيل الفوري.'
                      )}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div style={{ minWidth: 0 }}>
                  <label style={{ fontSize: 13, fontWeight: 700, display: 'block', marginBlockEnd: 8 }}>
                    {c.t('Choose Direct Payment Method', 'اختر وسيلة الدفع المباشر')}
                  </label>

              {methodsLoading ? (
                <div style={{ padding: '24px 0', textAlign: 'center', color: 'var(--bl-muted)' }}>
                  <Spinner />
                  <p style={{ margin: '8px 0 0', fontSize: 12.5 }}>{c.t('Loading active payment methods…', 'جاري تحميل طرق الدفع المتاحة…')}</p>
                </div>
              ) : activeMethods.length === 0 ? (
                /* Empty state when no payment methods are active in /admin/payments-gateways */
                <div className="bl-empty-notice">
                  <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'var(--bl-warning-soft)', color: 'var(--bl-warning)', display: 'grid', placeItems: 'center' }}>
                    <AlertCircle size={24} />
                  </div>
                  <h4>{c.t('No Active Payment Methods', 'لا توجد طرق دفع مفعلة')}</h4>
                  <p>
                    {c.t(
                      'No payment methods or gateways are currently enabled in the payment settings.',
                      'لم يتم تفعيل أي من بوابات الدفع أو طرق التحويل في إعدادات طرق الدفع بعد.'
                    )}
                  </p>
                  {canManage && (
                    <Link
                      to="/admin/payments-gateways"
                      className="bl-btn primary sm"
                      onClick={onClose}
                      style={{ marginBlockStart: 4 }}
                    >
                      <Settings size={13} />
                      {c.t('Configure Payment Methods', 'تهيئة طرق الدفع')}
                    </Link>
                  )}
                </div>
              ) : (
                /* Dynamic list of active methods configured in /admin/payments-gateways */
                <div style={{ display: 'grid', gap: 8, minWidth: 0 }}>
                  {activeMethods.map(m => {
                    const methodId = m.id || m.provider;
                    const active = (selectedMethod?.id || selectedMethod?.provider) === methodId;
                    return (
                      <div
                        key={methodId}
                        className={`bl-checkout-method-card${active ? ' active' : ''}`}
                        onClick={() => setSelectedMethodId(methodId)}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, overflow: 'hidden', flex: '1 1 0%', maxWidth: 'calc(100% - 75px)' }}>
                          <PaymentBrandIcon provider={m.provider} />
                          <div style={{ minWidth: 0, overflow: 'hidden', flex: 1 }}>
                            <b style={{ display: 'block', fontSize: 13, color: active ? 'var(--bl-text)' : 'inherit', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={m.name || m.provider}>
                              {m.name || m.provider}
                            </b>
                            {m.account && (
                              <small style={{ color: 'var(--bl-muted)', fontSize: 11.5, display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={m.account}>
                                {m.account}
                              </small>
                            )}
                          </div>
                        </div>
                        <span className={`bl-pill ${m.type === 'gateway' ? 'blue' : 'plain'}`} style={{ fontSize: 11, flexShrink: 0 }}>
                          {m.type === 'gateway' ? c.t('Gateway', 'بوابة دفع') : c.t('Manual', 'يدوي')}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Selected Method Details Panel */}
            {selectedMethod && (
              selectedMethod.type === 'manual' ? (
                /* Manual Transfer Dynamic Flow */
                <div style={{ padding: 14, borderRadius: 12, background: 'var(--bl-surface-2)', border: '1px solid var(--bl-border)', display: 'grid', gap: 12, minWidth: 0, width: '100%', boxSizing: 'border-box' }}>
                  <div style={{ minWidth: 0, width: '100%', overflow: 'hidden' }}>
                    <h4 style={{ margin: '0 0 6px', fontSize: 13, fontWeight: 750, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Landmark size={15} color="var(--bl-accent)" />
                      {c.t('Transfer Instructions & Account Details', 'بيانات التحويل وتعليمات الدفع')}
                    </h4>
                    
                    <BankTransferDetails method={selectedMethod} />
                    {/* Account / Wallet Card with 1-click Copy */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 10, background: 'var(--bl-surface)', border: '1px solid var(--bl-border)', margin: '8px 0', minWidth: 0, width: '100%', boxSizing: 'border-box', gap: 10 }}>
                      <div style={{ overflow: 'hidden', minWidth: 0, flex: '1 1 0%', maxWidth: 'calc(100% - 85px)' }}>
                        <small style={{ color: 'var(--bl-muted)', fontSize: 11, display: 'block', fontWeight: 600 }}>
                          {getAccountLabel(selectedMethod.provider)}
                        </small>
                        <strong
                          style={{
                            fontSize: 14,
                            color: 'var(--bl-text)',
                            letterSpacing: 0.5,
                            fontVariantNumeric: 'tabular-nums',
                            display: 'block',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: '100%',
                          }}
                          title={selectedMethod.account}
                        >
                          {selectedMethod.account || '—'}
                        </strong>
                      </div>
                      {selectedMethod.account && (
                        <button
                          type="button"
                          className={`bl-copy-btn${copied ? ' copied' : ''}`}
                          style={{ flexShrink: 0, minWidth: 70 }}
                          onClick={() => copyToClipboard(selectedMethod.account)}
                        >
                          {copied ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copied ? c.t('Copied!', 'تم النسخ!') : c.t('Copy', 'نسخ')}</span>
                        </button>
                      )}
                    </div>

                    {/* Customer Instructions from Dashboard */}
                    {selectedMethod.instructions && (
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7, padding: '8px 10px', borderRadius: 8, background: 'var(--bl-accent-soft)', fontSize: 12, color: 'var(--bl-text)', lineHeight: 1.45, minWidth: 0, width: '100%', boxSizing: 'border-box', overflow: 'hidden' }}>
                        <Info size={14} color="var(--bl-accent)" style={{ flexShrink: 0, marginTop: 2 }} />
                        <span style={{ wordBreak: 'break-word', overflowWrap: 'anywhere', minWidth: 0, flex: '1 1 0%' }}>{selectedMethod.instructions}</span>
                      </div>
                    )}
                  </div>

                  {/* Quick Receipt Status & Upload Trigger in Right Column */}
                  <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minWidth: 0 }}>
                      <label style={{ fontSize: 12, fontWeight: 700, margin: 0 }}>
                        {c.t('Payment Receipt Status', 'حالة إيصال الدفع')}
                      </label>
                      <span style={{ fontSize: 11, color: receiptFile ? 'var(--bl-success)' : 'var(--bl-muted)', fontWeight: 600 }}>
                        {receiptFile ? c.t('Attached ✓', 'مرفق ✓') : c.t('Required *', 'مطلوب *')}
                      </span>
                    </div>

                    {receiptFile ? (
                      <div className="bl-receipt-status-pill attached">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, overflow: 'hidden', flex: 1 }}>
                          <CheckCircle2 size={16} color="var(--bl-success)" style={{ flexShrink: 0 }} />
                          <span
                            className="bl-receipt-file-name"
                            title={receiptFile.name}
                            style={{
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                              display: 'block',
                              flex: 1,
                              minWidth: 0,
                            }}
                          >
                            {receiptFile.name}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="bl-receipt-action-btn"
                          onClick={() => fileInputRef.current?.click()}
                          style={{ flexShrink: 0 }}
                        >
                          {c.t('Change', 'تغيير')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="bl-btn"
                        onClick={() => fileInputRef.current?.click()}
                        style={{
                          width: '100%',
                          justifyContent: 'center',
                          gap: 8,
                          fontSize: 12.5,
                          background: 'var(--bl-surface)',
                          borderColor: 'var(--bl-border-strong)',
                          color: 'var(--bl-accent-2)'
                        }}
                      >
                        <UploadCloud size={16} />
                        <span>{c.t('Attach Receipt File', 'إرفاق ملف الإيصال')}</span>
                      </button>
                    )}
                  </div>

                  {/* Transaction reference */}
                  <label className="bl-field" style={{ margin: 0, minWidth: 0 }}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--bl-muted)' }}>
                      {c.t('Transfer Reference / Sender Phone (Optional)', 'رقم الحوالة أو هاتف المحوّل (اختياري)')}
                    </span>
                    <input
                      type="text"
                      className="bl-input"
                      style={{ fontSize: 12.5, width: '100%', boxSizing: 'border-box' }}
                      placeholder="e.g. TR-9823145 / 010xxxxxxxx"
                      value={txId}
                      onChange={e => setTxId(e.target.value)}
                    />
                  </label>
                </div>
              ) : (
                /* Instant automated gateway checkout notice (no manual provider review required). */
                <div style={{ padding: 14, borderRadius: 12, background: 'var(--bl-surface-2)', border: '1px solid var(--bl-border)', display: 'grid', gap: 10, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
                    <ShieldCheck size={17} color="var(--bl-success)" style={{ flexShrink: 0, marginTop: 1 }} />
                    <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.5, color: 'var(--bl-text)' }}>
                      {c.t(
                        'Instant automatic activation: you will complete payment securely on the payment gateway, and your plan or credits will activate immediately once confirmed—no manual review required.',
                        'تفعيل فوري وتلقائي: ستُكمل عملية الدفع بأمان عبر بوابة الدفع الإلكترونية، وسيتم تفعيل الباقة أو الرصيد تلقائيًا فور تأكيد العملية دون الحاجة لمراجعة يدوية.'
                      )}
                    </p>
                  </div>
                  {selectedMethod.provider === 'paymob' &&
                    (selectedMethod.paymentOption === 'wallet' || selectedMethod.id === 'paymob_wallet') && (
                      <label className="bl-field" style={{ margin: 0, minWidth: 0 }}>
                        <span style={{ fontSize: 12, fontWeight: 600 }}>
                          {c.t('Mobile Wallet Number', 'رقم المحفظة الإلكترونية')}
                        </span>
                        <input
                          type="tel"
                          dir="ltr"
                          className="bl-input"
                          maxLength={24}
                          placeholder="01012345678"
                          value={walletPhone}
                          onChange={event => setWalletPhone(event.target.value)}
                        />
                      </label>
                    )}
                </div>
              )
            )}
              </>
            )}
          </div>
        </div>
      )}

      {showWalletTopup && (
        <WalletTopupModal
          initialAmount={Math.max(10, Math.ceil(walletShortfall || 25))}
          currency={walletCurrency}
          onClose={() => setShowWalletTopup(false)}
        />
      )}

      {/* Full Size Receipt Zoom Lightbox */}
      {isZoomOpen && receiptPreview && typeof document !== 'undefined' && createPortal(
        <div className="bl-receipt-zoom-scrim" onClick={() => setIsZoomOpen(false)}>
          <div className="bl-receipt-zoom-wrap" onClick={e => e.stopPropagation()}>
            <button
              type="button"
              className="bl-receipt-zoom-close"
              onClick={() => setIsZoomOpen(false)}
              aria-label={c.t('Close preview', 'إغلاق المعاينة')}
            >
              <X size={18} />
            </button>
            <img src={receiptPreview} alt="Receipt Full Preview" className="bl-receipt-zoom-img" />
            <div className="bl-receipt-zoom-caption">
              <span>{receiptFile?.name}</span>
              <span style={{ marginInlineStart: 8, opacity: 0.75 }}>({((receiptFile?.size || 0) / 1024).toFixed(1)} KB)</span>
            </div>
          </div>
        </div>,
        document.body
      )}
    </Modal>
  );
}
