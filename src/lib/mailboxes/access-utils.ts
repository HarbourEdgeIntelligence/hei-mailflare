import { eq } from "drizzle-orm";
import type { AppDatabase } from "@/db";
import { licenseSettings } from "@/db/schema";
import { toLicenseStatus } from "@/lib/licenses/utils";

export async function isTeamMailboxSharingEnabled(db: AppDatabase): Promise<boolean> {
	try {
		const [settings] = await db
			.select()
			.from(licenseSettings)
			.where(eq(licenseSettings.id, "default"))
			.limit(1);
		if (!settings) return false;

		// HEI fork: the stored plan passes through the license unlock, like getLicenseEntitlements.
		const status = toLicenseStatus(settings);
		return status.active && (status.plan === "team" || status.plan === "business");
	} catch {
		return false;
	}
}
