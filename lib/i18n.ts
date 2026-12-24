/** Translation dictionaries for English and Roman Urdu. */

export type Language = "en" | "ur";

export const LANGUAGES: { value: Language; label: string; short: string }[] = [
  { value: "en", label: "English", short: "EN" },
  { value: "ur", label: "Roman Urdu", short: "UR" },
];

export const en = {
  "nav.home": "Home",
  "nav.howItWorks": "How It Works",
  "nav.explore": "Explore Donations",
  "nav.about": "About Us",
  "nav.volunteer": "Volunteer",
  "nav.faqs": "FAQs",
  "nav.signIn": "Sign In",
  "nav.getStarted": "Get Started",
  "nav.dashboard": "Dashboard",
  "nav.signOut": "Sign out",
  "nav.notifications": "Notifications",
  "nav.profile": "Profile",
  "nav.settings": "Settings",

  "hero.eyebrow": "Food rescue network · Karachi",
  "hero.title1": "Share a Meal.",
  "hero.title2": "Change a Life.",
  "hero.subtitle":
    "Connect surplus food with families in need across Karachi. Donate food, volunteer your time, and help build a community where every meal matters.",
  "hero.donate": "Donate Food",
  "hero.request": "Request Help",
  "hero.volunteer": "Become a Volunteer",

  "services.eyebrow": "Quick services",
  "services.title": "How can we help you today?",
  "services.subtitle": "Everything you need to give or receive help, one tap away.",
  "service.donate": "Donate Food",
  "service.request": "Request Food",
  "service.medical": "Medical Assistance",
  "service.volunteer": "Volunteer",
  "service.nearby": "Nearby Donations",
  "service.track": "Track Delivery",
  "service.ai": "AI Smart Match",
  "service.impact": "Community Impact",

  "impact.eyebrow": "Community impact",
  "impact.title": "Real meals. Real families. Recorded in real time.",
  "impact.subtitle": "Every number below is calculated from completed records on Khidmat.",
  "impact.meals": "Meals Delivered",
  "impact.families": "Families Supported",
  "impact.volunteers": "Active Volunteers",
  "impact.deliveries": "Successful Deliveries",
  "impact.donations": "Total Donations",

  "how.eyebrow": "How it works",
  "how.title": "From surplus to a shared meal in four steps",
  "how.step1.title": "A donor shares food",
  "how.step1.text": "Restaurants, halls, bakeries and households post surplus food with pickup times, quantity and area.",
  "how.step2.title": "Khidmat finds a family",
  "how.step2.text": "Approved requests are matched by distance, servings, dietary needs and urgency — with AI assistance.",
  "how.step3.title": "A volunteer collects it",
  "how.step3.text": "Verified volunteers claim the pickup, confirm collection and start the delivery with live status updates.",
  "how.step4.title": "The family receives it",
  "how.step4.text": "The receiver confirms delivery. The impact is recorded and everyone can see the difference.",

  "donations.eyebrow": "Available now",
  "donations.title": "Surplus food ready for pickup",
  "donations.subtitle": "Live listings from donors across Karachi. Exact addresses stay private until a volunteer claims a pickup.",
  "donations.viewAll": "View All Donations",
  "donations.viewDetails": "View Details",
  "donations.claim": "Claim Pickup",
  "donations.empty": "No donations are available right now.",
  "donations.emptyHint": "New listings appear here the moment a donor posts surplus food.",

  "ai.eyebrow": "Gemini powered matching",
  "ai.title": "Smarter Matching. Faster Help.",
  "ai.subtitle": "Khidmat shortlists eligible requests using real distance, quantity, deadline and dietary data, then asks Google Gemini to recommend the best match with a clear explanation.",
  "ai.cta": "Explore AI Matching",

  "map.eyebrow": "Karachi map",
  "map.title": "See where food is available",
  "map.subtitle": "Approximate area-level locations of available donations. Family addresses are never shown publicly.",

  "volunteer.eyebrow": "Volunteer network",
  "volunteer.title": "Be the reason a family eats tonight",
  "volunteer.subtitle": "Volunteers are the bridge between surplus food and a hungry family. Claim a pickup near you, deliver it with dignity, and track every step in one place.",

  "faq.eyebrow": "Questions",
  "faq.title": "Frequently asked questions",

  "footer.mission": "Khidmat connects surplus food with families across Karachi through a trusted network of donors, volunteers and welfare organizations.",
  "footer.quickLinks": "Quick Links",
  "footer.services": "Services",
  "footer.legal": "Legal",
  "footer.rights": "All rights reserved.",

  "auth.welcomeBack": "Welcome back",
  "auth.signInSubtitle": "Sign in to manage donations, pickups and requests.",
  "auth.email": "Email address",
  "auth.password": "Password",
  "auth.remember": "Remember me",
  "auth.forgot": "Forgot password?",
  "auth.signIn": "Sign In",
  "auth.continueGoogle": "Continue with Google",
  "auth.noAccount": "New to Khidmat?",
  "auth.createAccount": "Create Account",
  "auth.backHome": "Back to Home",
  "auth.createTitle": "Create your Khidmat account",
  "auth.createSubtitle": "Choose how you want to help. It takes less than a minute.",
  "auth.haveAccount": "Already have an account?",
} as const;

export type TranslationKey = keyof typeof en;

export const ur: Record<TranslationKey, string> = {
  "nav.home": "Home",
  "nav.howItWorks": "Kaam Kaise Hota Hai",
  "nav.explore": "Donations Dekhein",
  "nav.about": "Hamare Baare Mein",
  "nav.volunteer": "Volunteer",
  "nav.faqs": "Sawalat",
  "nav.signIn": "Sign In",
  "nav.getStarted": "Shuru Karein",
  "nav.dashboard": "Dashboard",
  "nav.signOut": "Sign out",
  "nav.notifications": "Notifications",
  "nav.profile": "Profile",
  "nav.settings": "Settings",

  "hero.eyebrow": "Food rescue network · Karachi",
  "hero.title1": "Khana Share Karein.",
  "hero.title2": "Zindagi Badlein.",
  "hero.subtitle":
    "Karachi mein bachay hue khane ko zarooratmand families tak pohanchayein. Khana donate karein, waqt volunteer karein, aur aisi community banayein jahan har meal matter kare.",
  "hero.donate": "Khana Donate Karein",
  "hero.request": "Madad Hasil Karein",
  "hero.volunteer": "Volunteer Banein",

  "services.eyebrow": "Quick services",
  "services.title": "Aaj hum aapki kaise madad karein?",
  "services.subtitle": "Madad dene ya lene ke liye sab kuch, sirf ek tap par.",
  "service.donate": "Khana Donate Karein",
  "service.request": "Khana Request Karein",
  "service.medical": "Medical Assistance",
  "service.volunteer": "Volunteer Banein",
  "service.nearby": "Qareebi Donations",
  "service.track": "Delivery Track Karein",
  "service.ai": "AI Smart Match",
  "service.impact": "Community Impact",

  "impact.eyebrow": "Community impact",
  "impact.title": "Asli meals. Asli families. Real time mein record.",
  "impact.subtitle": "Neeche diye gaye tamam numbers Khidmat ke mukammal records se nikale gaye hain.",
  "impact.meals": "Meals Delivered",
  "impact.families": "Families Supported",
  "impact.volunteers": "Active Volunteers",
  "impact.deliveries": "Successful Deliveries",
  "impact.donations": "Total Donations",

  "how.eyebrow": "Kaam kaise hota hai",
  "how.title": "Bachay hue khane se shared meal tak, chaar qadam",
  "how.step1.title": "Donor khana share karta hai",
  "how.step1.text": "Restaurants, halls, bakeries aur ghar apna bachaya hua khana pickup time, quantity aur area ke sath post karte hain.",
  "how.step2.title": "Khidmat family dhoondta hai",
  "how.step2.text": "Approved requests ko distance, servings, dietary needs aur urgency ke hisab se match kiya jata hai — AI ki madad se.",
  "how.step3.title": "Volunteer pickup karta hai",
  "how.step3.text": "Verified volunteers pickup claim karte hain, collection confirm karte hain aur live status ke sath delivery shuru karte hain.",
  "how.step4.title": "Family ko khana milta hai",
  "how.step4.text": "Receiver delivery confirm karta hai. Impact record hota hai aur sab log farq dekh sakte hain.",

  "donations.eyebrow": "Abhi available",
  "donations.title": "Pickup ke liye tayyar bachaya hua khana",
  "donations.subtitle": "Karachi bhar ke donors ki live listings. Volunteer claim karne tak exact address private rehta hai.",
  "donations.viewAll": "Tamam Donations Dekhein",
  "donations.viewDetails": "Tafseel Dekhein",
  "donations.claim": "Pickup Claim Karein",
  "donations.empty": "Is waqt koi donation available nahi hai.",
  "donations.emptyHint": "Donor ke surplus khana post karte hi nayi listings yahan nazar aayengi.",

  "ai.eyebrow": "Gemini powered matching",
  "ai.title": "Behtar Matching. Jaldi Madad.",
  "ai.subtitle": "Khidmat asli distance, quantity, deadline aur dietary data se eligible requests shortlist karta hai, phir Google Gemini se behtareen match aur uski wazahat maangta hai.",
  "ai.cta": "AI Matching Kholein",

  "map.eyebrow": "Karachi map",
  "map.title": "Dekhein khana kahan available hai",
  "map.subtitle": "Available donations ki approximate area-level locations. Families ke addresses kabhi public nahi hote.",

  "volunteer.eyebrow": "Volunteer network",
  "volunteer.title": "Aaj kisi family ke khane ki wajah banein",
  "volunteer.subtitle": "Volunteers bachay hue khane aur bhookhi family ke darmiyan pul hain. Apne qareeb pickup claim karein, izzat se deliver karein, aur har qadam ek jagah track karein.",

  "faq.eyebrow": "Sawalat",
  "faq.title": "Aksar poochay jane wale sawalat",

  "footer.mission": "Khidmat Karachi bhar mein donors, volunteers aur welfare organizations ke bharose mand network ke zariye bachay hue khane ko families tak pohanchata hai.",
  "footer.quickLinks": "Quick Links",
  "footer.services": "Services",
  "footer.legal": "Legal",
  "footer.rights": "Tamam huqooq mahfooz hain.",

  "auth.welcomeBack": "Wapas khush aamdeed",
  "auth.signInSubtitle": "Donations, pickups aur requests manage karne ke liye sign in karein.",
  "auth.email": "Email address",
  "auth.password": "Password",
  "auth.remember": "Mujhe yaad rakhein",
  "auth.forgot": "Password bhool gaye?",
  "auth.signIn": "Sign In",
  "auth.continueGoogle": "Google se continue karein",
  "auth.noAccount": "Khidmat par naye hain?",
  "auth.createAccount": "Account Banayein",
  "auth.backHome": "Wapas Home",
  "auth.createTitle": "Apna Khidmat account banayein",
  "auth.createSubtitle": "Chunein aap kaise madad karna chahte hain. Ek minute se kam waqt lagega.",
  "auth.haveAccount": "Pehle se account hai?",
};

export const DICTIONARIES: Record<Language, Record<TranslationKey, string>> = { en, ur };

export function translate(lang: Language, key: TranslationKey): string {
  return DICTIONARIES[lang][key] ?? en[key];
}
