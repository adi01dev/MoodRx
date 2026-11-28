import { useEffect, useState, useCallback } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { TokenBalance } from "@/components/TokenBalance";
import { TokenHistory } from "@/components/TokenHistory";
import { RewardsMarketplace } from "@/components/RewardsMarketplace";
import { api } from "@/lib/api";
import { Coins, History, Gift, Flame, CheckCircle2 } from "lucide-react";

interface StreakProgress {
  count: number;
  nextMilestone: number | null;
  rewardCoins: number;
  daysRemaining: number;
  claimedStreakMilestones: number[];
}

const RewardsPage = () => {
  const [activeTab, setActiveTab] = useState("overview");
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [streakInfo, setStreakInfo] = useState<StreakProgress>({
    count: 0,
    nextMilestone: 5,
    rewardCoins: 25,
    daysRemaining: 5,
    claimedStreakMilestones: [],
  });

  const fetchStreakStatus = useCallback(async () => {
    try {
      const response = await api.get("/rewards/wallet");
      const streak = response.data.streak;
      setStreakInfo({
        count: streak?.count ?? 0,
        nextMilestone: streak?.nextMilestone ?? 5,
        rewardCoins: streak?.rewardCoins ?? 25,
        daysRemaining: streak?.daysRemaining ?? 5,
        claimedStreakMilestones: response.data.claimedStreakMilestones || [],
      });
    } catch (error) {
      console.error("Error fetching streak milestone info:", error);
    }
  }, []);

  useEffect(() => {
    fetchStreakStatus();
  }, [fetchStreakStatus, refreshTrigger]);

  const fiveDayClaimed = streakInfo.claimedStreakMilestones.includes(5);
  const tenDayClaimed = streakInfo.claimedStreakMilestones.includes(10);
  const targetDays = streakInfo.nextMilestone || 10;
  const milestonePercent = Math.min(100, Math.round((streakInfo.count / targetDays) * 100));

  return (
    <DashboardLayout pageTitle="MoodCoins Rewards">
      <div className="space-y-6">
        {/* Introduction Section */}
        <section className="bg-wellness-yellow/10 rounded-lg p-6">
          <h2 className="text-xl font-bold text-wellness-yellow-dark flex items-center">
            <Coins className="mr-2 h-5 w-5" />
            MoodCoins (MC) Rewards System
          </h2>
          <p className="mt-2 text-gray-600">
            Earn MoodCoins for building healthy daily habits—journaling, completing wellness games,
            mindful activities, and reaching 5-day and 10-day activity streaks. Redeem your MC in the Rewards Store!
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-4 text-xs">
            <div className="bg-white/80 rounded-md p-2 border border-wellness-yellow/20">
              <p className="font-semibold text-gray-800">Daily Journal</p>
              <p className="text-wellness-green-dark font-bold">+5 MC / day</p>
            </div>
            <div className="bg-white/80 rounded-md p-2 border border-wellness-yellow/20">
              <p className="font-semibold text-gray-800">Meditation</p>
              <p className="text-wellness-green-dark font-bold">+5 MC / day</p>
            </div>
            <div className="bg-white/80 rounded-md p-2 border border-wellness-yellow/20">
              <p className="font-semibold text-gray-800">Wellness Game</p>
              <p className="text-wellness-green-dark font-bold">+10 MC / day</p>
            </div>
            <div className="bg-white/80 rounded-md p-2 border border-wellness-yellow/20">
              <p className="font-semibold text-gray-800">5-Day Streak</p>
              <p className="text-wellness-green-dark font-bold">+25 MC bonus</p>
            </div>
            <div className="bg-white/80 rounded-md p-2 border border-wellness-yellow/20">
              <p className="font-semibold text-gray-800">10-Day Streak</p>
              <p className="text-wellness-green-dark font-bold">+50 MC bonus</p>
            </div>
          </div>
        </section>

        {/* Tabs Navigation */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="grid grid-cols-4">
            <TabsTrigger value="overview" className="flex items-center">
              <Coins className="h-4 w-4 mr-1 md:mr-2" />
              <span>Overview</span>
            </TabsTrigger>
            <TabsTrigger value="marketplace" className="flex items-center">
              <Gift className="h-4 w-4 mr-1 md:mr-2" />
              <span className="hidden md:inline">Rewards Store</span>
              <span className="md:hidden">Store</span>
            </TabsTrigger>
            <TabsTrigger value="history" className="flex items-center">
              <History className="h-4 w-4 mr-1 md:mr-2" />
              <span>History</span>
            </TabsTrigger>
            <TabsTrigger value="redemptions" className="flex items-center">
              <CheckCircle2 className="h-4 w-4 mr-1 md:mr-2" />
              <span className="hidden md:inline">Redemptions</span>
              <span className="md:hidden">Redeemed</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <TokenBalance showDetails={true} refreshTrigger={refreshTrigger} />

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-xl flex items-center">
                    <Flame className="w-5 h-5 mr-2 text-orange-500" />
                    Streak Milestones
                  </CardTitle>
                  <CardDescription>
                    Earn one-time bonus MoodCoins for consecutive activity streaks
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-gray-600">Current Streak</span>
                    <span className="text-lg font-bold text-wellness-blue-dark">
                      {streakInfo.count} day{streakInfo.count !== 1 ? "s" : ""}
                    </span>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-gray-500 mb-1">
                      <span>
                        {streakInfo.nextMilestone
                          ? `Progress toward ${streakInfo.nextMilestone}-day bonus (+${streakInfo.rewardCoins} MC)`
                          : "All streak milestones earned!"}
                      </span>
                      <span>{milestonePercent}%</span>
                    </div>
                    <Progress value={milestonePercent} className="h-2" />
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="border rounded-md p-3 flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium">5-Day Streak</p>
                        <p className="text-xs text-gray-500">+25 MC bonus</p>
                      </div>
                      <Badge variant={fiveDayClaimed ? "default" : "outline"} className={fiveDayClaimed ? "bg-wellness-green text-white" : ""}>
                        {fiveDayClaimed ? "Claimed" : "Locked"}
                      </Badge>
                    </div>
                    <div className="border rounded-md p-3 flex items-center justify-between">
                      <div>
                        <p className="text-sm font-medium">10-Day Streak</p>
                        <p className="text-xs text-gray-500">+50 MC bonus</p>
                      </div>
                      <Badge variant={tenDayClaimed ? "default" : "outline"} className={tenDayClaimed ? "bg-wellness-green text-white" : ""}>
                        {tenDayClaimed ? "Claimed" : "Locked"}
                      </Badge>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
            <TokenHistory refreshTrigger={refreshTrigger} />
          </TabsContent>

          <TabsContent value="marketplace">
            <RewardsMarketplace onRedemptionSuccess={() => setRefreshTrigger((prev) => prev + 1)} />
          </TabsContent>

          <TabsContent value="history">
            <TokenHistory refreshTrigger={refreshTrigger} />
          </TabsContent>

          <TabsContent value="redemptions">
            <TokenHistory
              refreshTrigger={refreshTrigger}
              filterType="REDEEM"
              title="Redemption History"
            />
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
};

export default RewardsPage;
