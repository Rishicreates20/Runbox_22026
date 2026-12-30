#include <bits/stdc++.h>
using namespace std;
int main(){ios::sync_with_stdio(false);cin.tie(nullptr);int n,m,k;cin>>n>>m>>k;vector<vector<pair<int,int>>>g(n+1);
for(int i=0;i<m;i++){int u,v,w;cin>>u>>v>>w;g[u].push_back({v,w});}
const long long INF=LLONG_MAX;vector<vector<long long>>d(n+1,vector<long long>(k+1,INF));
priority_queue<tuple<long long,int,int>,vector<tuple<long long,int,int>>,greater<>>pq;d[1][0]=0;pq.push({0,1,0});
while(!pq.empty()){auto[dd,u,j]=pq.top();pq.pop();if(dd>d[u][j])continue;for(auto[v,w]:g[u]){if(dd+w<d[v][j]){d[v][j]=dd+w;pq.push({d[v][j],v,j});}
if(j<k&&dd<d[v][j+1]){d[v][j+1]=dd;pq.push({dd,v,j+1});}}}
long long b=*min_element(d[n].begin(),d[n].end());cout<<(b==INF?-1:b)<<"\n";}
