#include <bits/stdc++.h>
using namespace std;
int main(){ios::sync_with_stdio(false);cin.tie(nullptr);int n;cin>>n;vector<array<int,2>>t(1,{0,0});int best=0;
for(int i=0;i<n;i++){int x;cin>>x;if(i){int u=0,v=0;for(int b=29;b>=0;b--){int bit=(x>>b)&1;if(t[u][!bit]){v|=1<<b;u=t[u][!bit];}else u=t[u][bit];}best=max(best,v);}
int u=0;for(int b=29;b>=0;b--){int bit=(x>>b)&1;if(!t[u][bit]){t[u][bit]=t.size();t.push_back({0,0});}u=t[u][bit];}}cout<<best<<"\n";}
