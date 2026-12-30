#include <bits/stdc++.h>
using namespace std;
int main(){ios::sync_with_stdio(false);cin.tie(nullptr);int n,m;cin>>n>>m;vector<int>g(n*m);for(auto&x:g)cin>>x;
vector<int>d(n*m,-1);int s=find(g.begin(),g.end(),1)-g.begin();deque<int>q;
// 0-1 BFS: moving into land of the first island costs 0
q.push_back(s);d[s]=0;vector<int>comp(n*m,0);comp[s]=1;vector<int>st={s};
while(!st.empty()){int u=st.back();st.pop_back();int r=u/m,c=u%m;int dr[4]={1,-1,0,0},dc[4]={0,0,1,-1};
for(int k=0;k<4;k++){int a=r+dr[k],b=c+dc[k];if(a<0||b<0||a>=n||b>=m)continue;int v=a*m+b;if(g[v]&&!comp[v]){comp[v]=1;st.push_back(v);}}}
q.clear();fill(d.begin(),d.end(),-1);for(int i=0;i<n*m;i++)if(comp[i]){d[i]=0;q.push_back(i);}
while(!q.empty()){int u=q.front();q.pop_front();int r=u/m,c=u%m;int dr[4]={1,-1,0,0},dc[4]={0,0,1,-1};
for(int k=0;k<4;k++){int a=r+dr[k],b=c+dc[k];if(a<0||b<0||a>=n||b>=m)continue;int v=a*m+b;if(d[v]>=0)continue;
if(g[v]){cout<<d[u]<<"\n";return 0;}d[v]=d[u]+1;q.push_back(v);}}}
