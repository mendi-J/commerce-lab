import type { Metadata } from "next";
import { requireCustomer } from "@/lib/auth/guards";
import { getAccount } from "@/server/account";
import { PageHeader } from "@/components/ui/misc";
import { AvatarCard, ContactCard, PersonalInfoForm, type ProfileAccount } from "@/components/account/profile-forms";

export const metadata: Metadata = { title: "Profile · CommerceLab" };

export default async function ProfilePage() {
  const user = await requireCustomer("/account/profile");
  const a = await getAccount(user.id);
  const account: ProfileAccount = JSON.parse(
    JSON.stringify({
      email: a.email,
      emailVerifiedAt: a.emailVerifiedAt,
      firstName: a.firstName,
      lastName: a.lastName,
      phone: a.phone,
      phoneVerifiedAt: a.phoneVerifiedAt,
      profile: a.profile ? { avatarUrl: a.profile.avatarUrl, dateOfBirth: a.profile.dateOfBirth, gender: a.profile.gender, bio: a.profile.bio } : null,
    }),
  );
  return (
    <div className="space-y-6">
      <PageHeader title="Profile" description="Manage your personal details and how we contact you." />
      <AvatarCard account={account} />
      <PersonalInfoForm account={account} />
      <ContactCard account={account} />
    </div>
  );
}
